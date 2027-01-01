-- GENERADO por scripts/ci/esquema.mjs: no editar a mano. Es el esquema que dejan las migraciones de
-- supabase/migrations, y el workflow esquema lo verifica en cada PR. Tras una migración: node scripts/ci/esquema.mjs

set local check_function_bodies = off;
set local search_path to '';
-- ===== 1. extensiones =====
create extension if not exists "pg_stat_statements" with schema "extensions";
create extension if not exists "pg_trgm" with schema "public";
create extension if not exists "pgcrypto" with schema "extensions";
create extension if not exists "plpgsql" with schema "pg_catalog";
create extension if not exists "supabase_vault" with schema "vault";
create extension if not exists "unaccent" with schema "public";
create extension if not exists "uuid-ossp" with schema "extensions";
create extension if not exists "vector" with schema "public";
-- ===== 2. enums =====
create type public."subscription_status" as enum ('active', 'trialing', 'past_due', 'paused', 'canceled');
create type public."subscription_tier" as enum ('free', 'pro', 'pro_plus');
create type public."tournament_permission" as enum ('tournament.view', 'tournament.edit', 'tournament.delete', 'players.manage', 'groups.manage', 'play.run', 'members.manage');
-- ===== 3. secuencias =====
create sequence public."cerebro_events_id_seq" as bigint increment by 1 minvalue 1 maxvalue 9223372036854775807 start with 1 cache 1;
create sequence public."coach_events_id_seq" as bigint increment by 1 minvalue 1 maxvalue 9223372036854775807 start with 1 cache 1;
create sequence public."cost_tracking_id_seq" as bigint increment by 1 minvalue 1 maxvalue 9223372036854775807 start with 1 cache 1;
-- ===== 4. tablas =====
create table public."ai_usage" (
  "id" uuid default gen_random_uuid() not null,
  "created_at" timestamp with time zone default now() not null,
  "ai_env" text not null,
  "role" text not null,
  "provider" text,
  "model" text,
  "status" text not null,
  "fallback_used" boolean default false not null,
  "attempts" integer default 0 not null,
  "tokens_in" integer default 0 not null,
  "tokens_out" integer default 0 not null,
  "latency_ms" integer default 0 not null,
  "cost_usd" numeric(12,8) default 0 not null,
  "error_kind" text,
  "user_id" uuid,
  "surface" text,
  "cache_read_tokens" integer default 0 not null,
  "cache_write_tokens" integer default 0 not null,
  "session_id" uuid
);
create table public."analytics_events" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "event_type" text not null,
  "event_data" jsonb default '{}'::jsonb,
  "session_id" text,
  "device_type" text,
  "created_at" timestamp with time zone default now()
);
create table public."categories" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "tournament_id" uuid not null,
  "name" text not null,
  "handicap_min" numeric(4,1),
  "handicap_max" numeric(4,1),
  "gender" text,
  "created_at" timestamp with time zone default now(),
  "default_tee_color" text,
  "capitan_player_id" uuid
);
create table public."cerebro_events" (
  "id" bigint default nextval('public.cerebro_events_id_seq'::regclass) not null,
  "user_id" uuid,
  "event_type" text not null,
  "event_payload" jsonb not null,
  "weights_snapshot" jsonb,
  "latency_ms" integer,
  "cost_usd" numeric(8,5),
  "created_at" timestamp with time zone default now() not null
);
create table public."cerebro_weights" (
  "id" uuid default gen_random_uuid() not null,
  "parameter_type" text not null,
  "parameter_key" text not null,
  "current_weight" numeric(5,4) not null,
  "previous_weight" numeric(5,4),
  "user_cluster_id" uuid,
  "source" text not null,
  "version" integer default 1 not null,
  "locked_until" timestamp with time zone,
  "last_auto_update_at" timestamp with time zone,
  "last_manual_override_at" timestamp with time zone,
  "updated_at" timestamp with time zone default now() not null
);
create table public."coach_episodic_memory" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "category" text not null,
  "fact" text not null,
  "confidence" numeric(3,2) not null,
  "source_session_id" uuid,
  "source_message_id" uuid,
  "superseded_by" uuid,
  "expires_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null
);
create table public."coach_eval_traces" (
  "id" uuid default gen_random_uuid() not null,
  "run_id" text not null,
  "case_id" text not null,
  "tags" text[] default '{}'::text[] not null,
  "coach_model" text not null,
  "user_message" text not null,
  "final_text" text not null,
  "tools_used" text[] default '{}'::text[] not null,
  "correctness_pass" boolean not null,
  "correctness_reasons" text[] default '{}'::text[] not null,
  "six_pieces_applicable" boolean default false not null,
  "six_pieces_score" integer,
  "six_pieces_missing" text[] default '{}'::text[] not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."coach_events" (
  "id" bigint default nextval('public.coach_events_id_seq'::regclass) not null,
  "user_id" uuid not null,
  "type" text not null,
  "payload" jsonb not null,
  "related_plan_id" uuid,
  "related_session_id" uuid,
  "created_at" timestamp with time zone default now() not null
);
create table public."coach_plans" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "pattern_id" text not null,
  "pattern_version" integer default 1 not null,
  "hypothesis" text not null,
  "rule" text not null,
  "metric" text not null,
  "target_value" numeric not null,
  "target_op" text default 'lte'::text not null,
  "baseline_value" numeric,
  "duration_days" integer default 21 not null,
  "status" text default 'active'::text not null,
  "resolution_reason" text,
  "observation_data" jsonb not null,
  "assigned_by" text default 'tAIger'::text not null,
  "session_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "resolved_at" timestamp with time zone
);
create table public."collective_insights" (
  "id" uuid default gen_random_uuid() not null,
  "pattern_type" text not null,
  "handicap_range" text not null,
  "insight" text not null,
  "sample_size" integer default 0 not null,
  "confidence" numeric default 0 not null,
  "computed_at" timestamp with time zone default now() not null
);
create table public."cost_tracking" (
  "id" bigint default nextval('public.cost_tracking_id_seq'::regclass) not null,
  "user_id" uuid,
  "feature" text not null,
  "provider" text not null,
  "tokens_input" integer,
  "tokens_output" integer,
  "cost_usd" numeric(8,5) not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."course_holes" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "course_id" uuid not null,
  "numero" integer not null,
  "par" integer not null,
  "stroke_index" integer,
  "yardaje_negras" integer,
  "yardaje_azul" integer,
  "yardaje_blanco" integer,
  "yardaje_rojo" integer,
  "descripcion" text,
  "recorrido" text,
  "fuente_yardaje" text,
  "yardaje_verificado_at" date
);
create table public."course_si_proposals" (
  "id" uuid default gen_random_uuid() not null,
  "course_id" uuid,
  "proposed_by" uuid,
  "stroke_index" jsonb not null,
  "status" text default 'pending'::text,
  "created_at" timestamp with time zone default now()
);
create table public."course_tees" (
  "id" uuid default gen_random_uuid() not null,
  "course_id" uuid not null,
  "nombre" text not null,
  "yardaje_total" integer,
  "par_total" integer,
  "rating" numeric(4,1),
  "slope" integer,
  "genero" text default 'M'::text,
  "created_at" timestamp with time zone default now(),
  "front_course_rating" numeric(4,1),
  "front_slope_rating" integer,
  "front_bogey_rating" numeric(4,1),
  "back_course_rating" numeric(4,1),
  "back_slope_rating" integer,
  "back_bogey_rating" numeric(4,1),
  "bogey_rating" numeric(4,1),
  "total_yards" integer,
  "total_meters" integer,
  "fuente" text default 'manual'::text
);
create table public."courses" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "nombre" text not null,
  "ciudad" text,
  "pais" text default 'Chile'::text not null,
  "slope_rating" integer default 113,
  "course_rating" numeric(4,1),
  "par_total" integer default 72 not null,
  "foto_url" text,
  "sitio_web" text,
  "latitud" numeric(10,7),
  "longitud" numeric(10,7),
  "fuente" text default 'manual'::text,
  "fuente_id" text,
  "activa" boolean default true,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "tipo_recorrido" text default '18h'::text,
  "parent_id" uuid,
  "loop_nombre" text,
  "datos_verificados" boolean default false,
  "si_verificado" boolean default false,
  "fedegolf_club_id" integer,
  "fedegolf_cancha_id" integer,
  "fedegolf_synced_at" timestamp with time zone,
  "canonical_course_id" uuid,
  "nombre_canonico" text generated always as (lower(regexp_replace(nombre, '\s*\((DAMAS|VARONES|CABALLEROS)\)\s*'::text, ''::text, 'gi'::text))) stored,
  "genero_norm" text generated always as (
CASE
    WHEN (nombre ~* '\(DAMAS\)'::text) THEN 'D'::text
    WHEN (nombre ~* '\(VARONES\)|\(CABALLEROS\)'::text) THEN 'V'::text
    ELSE 'X'::text
END) stored
);
create table public."dev_pendientes" (
  "id" uuid default gen_random_uuid() not null,
  "sprint" text,
  "titulo" text,
  "descripcion" text,
  "prioridad" text,
  "resuelto" boolean default false,
  "created_at" timestamp with time zone default now()
);
create table public."e2e_runs" (
  "id" uuid default gen_random_uuid() not null,
  "status" text not null,
  "triggered_by" uuid,
  "github_run_id" bigint,
  "github_run_url" text,
  "branch" text,
  "commit_sha" text,
  "base_url" text,
  "started_at" timestamp with time zone default now(),
  "finished_at" timestamp with time zone,
  "summary" jsonb default '{"total": 0, "failed": 0, "passed": 0, "skipped": 0}'::jsonb,
  "results" jsonb default '[]'::jsonb,
  "error_message" text,
  "created_at" timestamp with time zone default now()
);
create table public."error_logs" (
  "id" uuid default gen_random_uuid() not null,
  "level" text default 'error'::text not null,
  "message" text not null,
  "source" text,
  "page" text,
  "user_id" uuid,
  "metadata" jsonb default '{}'::jsonb,
  "resolved" boolean default false,
  "created_at" timestamp with time zone default now()
);
create table public."evaluation_runs" (
  "id" uuid default gen_random_uuid() not null,
  "triggered_by" text not null,
  "ola_version" text,
  "profiles_evaluated" text[],
  "results" jsonb not null,
  "pass" boolean not null,
  "evaluator_notes" text,
  "created_at" timestamp with time zone default now() not null
);
create table public."external_priors_amateur_benchmarks" (
  "id" bigint generated always as identity not null,
  "source_id" uuid not null,
  "handicap_bucket" text not null,
  "metric_key" text not null,
  "percentile" integer not null,
  "value" numeric not null,
  "sample_size" integer,
  "created_at" timestamp with time zone default now() not null
);
create table public."external_priors_course_norms" (
  "id" bigint generated always as identity not null,
  "source_id" uuid not null,
  "course_external_id" text not null,
  "course_name" text,
  "region" text,
  "par" integer,
  "slope_rating" integer,
  "course_rating" numeric,
  "metadata" jsonb,
  "created_at" timestamp with time zone default now() not null
);
create table public."external_priors_handicap_dist" (
  "id" bigint generated always as identity not null,
  "source_id" uuid not null,
  "region" text not null,
  "gender" text default 'all'::text not null,
  "age_bucket" text default 'all'::text not null,
  "handicap_bin" text not null,
  "proportion" numeric not null,
  "year" integer default 0 not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."fedegolf_credentials" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "rut_encrypted" text not null,
  "password_encrypted" text not null,
  "ultimo_sync" timestamp with time zone,
  "ultimo_indice" numeric(4,1),
  "activo" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "ultimo_sync_tarjetas" timestamp with time zone,
  "sin_indice_desde" timestamp with time zone
);
create table public."flights" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "tournament_id" uuid not null,
  "name" text not null,
  "tee_time" timestamp with time zone,
  "created_at" timestamp with time zone default now()
);
create table public."garmin_connections" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "access_token" text,
  "refresh_token" text,
  "token_expires_at" timestamp with time zone,
  "garmin_user_id" text,
  "last_sync" timestamp with time zone,
  "status" text default 'pending'::text,
  "created_at" timestamp with time zone default now()
);
create table public."golf_rules" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "category" text not null,
  "rule_key" text not null,
  "rule_data" jsonb not null,
  "description" text,
  "source" text,
  "version" text default '2024'::text,
  "created_at" timestamp with time zone default now()
);
create table public."handicap_history" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "handicap_index" numeric(4,1),
  "source" text default 'manual'::text,
  "calculated_at" timestamp with time zone default now()
);
create table public."historical_rounds" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "course_name" text not null,
  "tee_color" text,
  "played_at" date not null,
  "scores" jsonb default '[]'::jsonb not null,
  "total_gross" integer,
  "notes" text,
  "privacy" text default 'private'::text not null,
  "created_at" timestamp with time zone default now(),
  "total_neto" integer,
  "total_stableford" integer,
  "course_id" uuid,
  "import_confidence" numeric(3,2) default 1.00,
  "holes_played" integer not null,
  "import_source" text default 'manual'::text,
  "course_rating" numeric(4,1),
  "slope_rating" integer,
  "metadata" jsonb,
  "garmin_scorecard_id" text,
  "diferencial" numeric(5,2),
  "formato_juego" text default 'stroke_play'::text not null,
  "modo_juego" text default 'gross'::text not null,
  "par_per_hole" jsonb,
  "excluded_from_handicap" boolean default false not null,
  "fedegolf_ticket" text,
  "vale_doble" boolean default false not null,
  "match_result" text,
  "team_name" text,
  "adjusted_gross" integer
);
create table public."hole_scores" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "round_id" uuid not null,
  "hole_number" integer not null,
  "par" integer not null,
  "gross_score" integer,
  "net_score" integer,
  "points" integer default 0,
  "source" text default 'manual_player'::text not null,
  "status" text default 'pending'::text not null,
  "garmin_activity_id" text,
  "garmin_shot_data" jsonb,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "putts" integer,
  "fairway_hit" boolean,
  "gir" boolean
);
create table public."hole_scores_orden" (
  "round_id" uuid not null,
  "hole_number" integer not null,
  "dispositivo" uuid not null,
  "seq" bigint not null
);
create table public."import_jobs" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "source" text not null,
  "status" text default 'pending'::text not null,
  "total_detected" integer default 0,
  "total_valid" integer default 0,
  "total_excluded" integer default 0,
  "total_imported" integer default 0,
  "raw_data" jsonb,
  "mapped_data" jsonb,
  "errors" jsonb,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "completed_at" timestamp with time zone,
  "total_updated" integer,
  "unsaved_rounds" jsonb
);
create table public."inbox_reports" (
  "id" uuid default gen_random_uuid() not null,
  "telegram_message_id" bigint not null,
  "telegram_chat_id" bigint not null,
  "telegram_user_id" bigint,
  "telegram_media_group_id" text,
  "telegram_msg_date" timestamp with time zone not null,
  "texto" text,
  "caption" text,
  "fotos_paths" text[] default '{}'::text[] not null,
  "audio_path" text,
  "reply_to_report_id" uuid,
  "recibido_en" timestamp with time zone default now() not null,
  "editado_en" timestamp with time zone,
  "procesado_en" timestamp with time zone,
  "status" text default 'nuevo'::text not null,
  "prioridad" text,
  "categoria" text,
  "ruta_afectada" text,
  "resumen_corto" text,
  "rama_fix" text,
  "enlace_auditoria" text,
  "notas" text
);
create table public."indice_historial" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "indice" numeric(4,1) not null,
  "fecha" timestamp with time zone default now() not null,
  "fuente" text default 'manual'::text not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."knowledge_chunks" (
  "id" uuid default gen_random_uuid() not null,
  "source_id" uuid not null,
  "block_key" text not null,
  "breadcrumb" text not null,
  "rule_anchor" text,
  "content" text not null,
  "contextual_prefix" text,
  "content_for_embed" text not null,
  "embedding" public.vector(1536),
  "chunk_hash" text not null,
  "page_start" integer,
  "page_end" integer,
  "token_count" integer not null,
  "created_at" timestamp with time zone default now() not null,
  "tsv" tsvector generated always as (to_tsvector('simple'::regconfig, COALESCE(content, ''::text))) stored
);
create table public."knowledge_sources" (
  "id" uuid default gen_random_uuid() not null,
  "slug" text not null,
  "title" text not null,
  "authors" text[] default '{}'::text[] not null,
  "url_source" text not null,
  "url_local_pdf" text,
  "block_key" text not null,
  "jurisdiction" text not null,
  "priority_rank" integer default 100 not null,
  "is_authoritative_for" text[] default '{}'::text[] not null,
  "legal_basis" text not null,
  "source_hash" text,
  "ingested_at" timestamp with time zone,
  "chunk_count" integer default 0 not null,
  "ingest_cost_usd" numeric(8,4) default 0 not null,
  "status" text default 'pending'::text not null,
  "error_message" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);
create table public."llm_models" (
  "id" uuid default gen_random_uuid() not null,
  "model_id" text not null,
  "role" text not null,
  "status" text not null,
  "context_window" integer,
  "cost_per_1m_tokens_input" numeric(8,4),
  "cost_per_1m_tokens_output" numeric(8,4),
  "embedding_dim" integer,
  "fallback_to_model_id" text,
  "config" jsonb,
  "created_at" timestamp with time zone default now() not null
);
create table public."match_pairings" (
  "id" uuid default gen_random_uuid() not null,
  "ronda_id" uuid not null,
  "jugador_a_id" uuid not null,
  "jugador_b_id" uuid not null,
  "hcp_diff_a" integer default 0,
  "hcp_diff_b" integer default 0,
  "nassau" boolean default false,
  "resultado" jsonb,
  "created_at" timestamp with time zone default now()
);
create table public."notification_preferences" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "birdies" boolean default true,
  "eagles" boolean default true,
  "leader_changes" boolean default true,
  "round_updates" boolean default true,
  "round_finished" boolean default true,
  "marketing" boolean default false,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "indice_cambios" boolean default true not null
);
create table public."pattern_definitions" (
  "id" uuid default gen_random_uuid() not null,
  "pattern_key" text not null,
  "name" text not null,
  "description" text,
  "generation" integer default 0 not null,
  "formula_kind" text not null,
  "formula_payload" jsonb not null,
  "applicable_when" jsonb,
  "weight" numeric(5,4) default 0.5 not null,
  "version" integer default 1 not null,
  "source" text not null,
  "status" text default 'active'::text not null,
  "validation_metadata" jsonb,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);
create table public."pattern_observations" (
  "id" bigint generated always as identity not null,
  "pattern_id" uuid not null,
  "pattern_key" text not null,
  "pattern_version" integer not null,
  "round_id" uuid not null,
  "user_id" uuid not null,
  "value" numeric not null,
  "metadata" jsonb,
  "computed_at" timestamp with time zone default now() not null
);
create table public."plan_outcomes" (
  "id" uuid default gen_random_uuid() not null,
  "plan_id" uuid not null,
  "user_id" uuid not null,
  "historical_round_id" uuid,
  "ronda_libre_id" uuid,
  "played_at" timestamp with time zone not null,
  "metric_value" numeric not null,
  "delta_vs_baseline" numeric,
  "target_reached" boolean not null,
  "compliance" text not null,
  "metadata" jsonb,
  "created_at" timestamp with time zone default now() not null
);
create table public."player_patterns" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "pattern_type" text not null,
  "confidence" numeric(3,2) default 0.0,
  "data_points" integer default 0,
  "metadata" jsonb default '{}'::jsonb,
  "first_detected" timestamp with time zone default now(),
  "last_updated" timestamp with time zone default now(),
  "status" text default 'active'::text
);
create table public."player_psych_profile" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "onboarding_completed" boolean default false,
  "onboarding_answers" jsonb default '{}'::jsonb,
  "identity_score" numeric(3,1),
  "pressure_response" text,
  "motivation_type" text,
  "primary_fear" text,
  "updated_at" timestamp with time zone default now()
);
create table public."players" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "tournament_id" uuid not null,
  "user_id" uuid,
  "category_id" uuid,
  "flight_id" uuid,
  "handicap_at_registration" numeric(4,1),
  "status" text default 'pending'::text not null,
  "created_at" timestamp with time zone default now(),
  "tees" text,
  "status_reason" text,
  "status_changed_at" timestamp with time zone,
  "pending_user_id" uuid,
  "player_name" text,
  "tee_id" uuid,
  "genero" text
);
create table public."profiles" (
  "id" uuid not null,
  "email" text not null,
  "name" text not null,
  "role" text default 'player'::text not null,
  "indice" numeric(4,1),
  "avatar_url" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "patterns_need_recalc" boolean default false,
  "cpi_score" numeric(5,2),
  "cpi_updated_at" timestamp with time zone,
  "cpi_trend" numeric(6,4),
  "cpi_status" text default 'insufficient_data'::text,
  "analysis_level" text,
  "golf_goals" text,
  "indice_golfers" numeric(4,1),
  "indice_golfers_updated_at" timestamp with time zone,
  "nivel" integer default 1,
  "nivel_updated_at" timestamp with time zone,
  "nivel_expires_at" timestamp with time zone,
  "cerebro_v3_enabled" boolean default false not null,
  "target_handicap" numeric(4,1),
  "target_deadline" date,
  "target_set_at" timestamp with time zone,
  "default_tee_color" text,
  "genero" text,
  "fecha_nacimiento" date,
  "coach_access_enabled" boolean default false not null,
  "subscription_tier" public.subscription_tier default 'free'::public.subscription_tier not null,
  "subscription_status" public.subscription_status default 'active'::public.subscription_status not null,
  "trial_rounds_remaining" integer,
  "trial_ends_at" timestamp with time zone,
  "is_founding_member" boolean default false not null,
  "founding_member_at" timestamp with time zone
);
create table public."push_subscriptions" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "endpoint" text not null,
  "p256dh" text not null,
  "auth" text not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public."rag_query_log" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "query" text not null,
  "query_embedding" public.vector(1536),
  "jurisdictions_filter" text[],
  "top_k_requested" integer not null,
  "hybrid_alpha" numeric(3,2) not null,
  "total_candidates" integer not null,
  "returned_count" integer not null,
  "top_score" numeric(8,6),
  "bottom_score" numeric(8,6),
  "cited_chunk_ids" uuid[] not null,
  "latency_ms" integer not null,
  "cost_usd" numeric(10,8) not null,
  "embedding_model" text not null,
  "reranker_model" text not null,
  "error_code" text,
  "created_at" timestamp with time zone default now() not null
);
create table public."rate_limit_hits" (
  "key" text not null,
  "count" integer not null,
  "reset_at" timestamp with time zone not null
);
create table public."ronda_equipo_jugadores" (
  "id" uuid default gen_random_uuid() not null,
  "equipo_id" uuid not null,
  "jugador_id" uuid not null,
  "orden" integer default 0 not null
);
create table public."ronda_equipos" (
  "id" uuid default gen_random_uuid() not null,
  "ronda_id" uuid not null,
  "nombre" text not null,
  "handicap_equipo" numeric(4,1),
  "scores" jsonb default '{}'::jsonb,
  "created_at" timestamp with time zone default now(),
  "handicap_equipo_juego" smallint,
  "updated_at" timestamp with time zone default now(),
  "handicap_origen" text default 'calculado'::text not null,
  "anotador_user_id" uuid,
  "anotador_nombre" text,
  "drive_jugadores" text[],
  "drives" jsonb default '{}'::jsonb not null,
  "terminado_at" timestamp with time zone,
  "push_hoyos_avisados" integer default 0 not null
);
create table public."ronda_equipos_scores_orden" (
  "equipo_id" uuid not null,
  "dispositivo" uuid not null,
  "seq" bigint not null
);
create table public."ronda_libre_golpes_tardios" (
  "id" uuid default gen_random_uuid() not null,
  "ronda_id" uuid not null,
  "jugador_id" uuid,
  "equipo_id" uuid,
  "hoyo" smallint not null,
  "golpes" smallint not null,
  "de_user_id" uuid not null,
  "turno" integer,
  "llego_at" timestamp with time zone default now() not null
);
create table public."ronda_libre_juego_orden" (
  "ronda_id" uuid not null,
  "clave" text not null,
  "dispositivo" uuid not null,
  "seq" bigint not null
);
create table public."ronda_libre_jugadores" (
  "id" uuid default gen_random_uuid() not null,
  "ronda_id" uuid,
  "nombre" text not null,
  "user_id" uuid,
  "scores" jsonb default '{}'::jsonb,
  "created_at" timestamp with time zone default now(),
  "nombre_invitado" text,
  "telefono_invitado" text,
  "is_guest" boolean default false,
  "tarjeta_aceptada" boolean,
  "pending_user_id" uuid,
  "handicap" numeric(4,1) default NULL::numeric,
  "tees" text,
  "perfil_sugerido_id" uuid,
  "handicap_de_inscripcion" boolean default false not null,
  "updated_at" timestamp with time zone default now(),
  "fuera_del_hoyo" jsonb default '{}'::jsonb not null,
  "hcp_a_mano" numeric,
  "indice_propio" numeric
);
create table public."ronda_libre_primer_golpe" (
  "ronda_id" uuid not null,
  "en" timestamp with time zone default now() not null
);
create table public."ronda_libre_puntitos" (
  "id" uuid default gen_random_uuid() not null,
  "ronda_id" uuid not null,
  "jugador_id" uuid not null,
  "hoyo" integer not null,
  "puntito_id" text not null,
  "created_at" timestamp with time zone default clock_timestamp() not null
);
create table public."ronda_libre_retiros" (
  "jugador_id" uuid not null,
  "ronda_id" uuid not null,
  "desde_hoyo" integer not null,
  "created_at" timestamp with time zone default clock_timestamp() not null
);
create table public."ronda_libre_scores_orden" (
  "jugador_id" uuid not null,
  "dispositivo" uuid not null,
  "seq" bigint not null
);
create table public."rondas_libres" (
  "id" uuid default gen_random_uuid() not null,
  "codigo" text not null,
  "creador_id" uuid,
  "course_id" uuid,
  "course_name" text not null,
  "tees" text default 'blanco'::text,
  "holes" integer default 18,
  "fecha" date not null,
  "estado" text default 'en_curso'::text not null,
  "created_at" timestamp with time zone default now(),
  "modo_juego" text default 'gross'::text,
  "hoyo_inicio" integer default 1,
  "admin_mode" boolean default false,
  "admin_user_id" uuid,
  "recorridos" jsonb,
  "custom_stroke_index" jsonb,
  "course_snapshot" jsonb,
  "formato_juego" text default 'stroke_play'::text not null,
  "es_demo" boolean default false not null,
  "hcp_pct" smallint default 100 not null,
  "reglas_juego" jsonb,
  "drives_minimo" smallint,
  "anotador_turno" integer default 0 not null,
  "anotadores_previos" uuid[] default '{}'::uuid[] not null,
  "si_course_id" uuid,
  "tardios_usados_at" timestamp with time zone,
  "push_hoyos_avisados" integer default 0 not null,
  "stableford_points" jsonb
);
create table public."round_metrics" (
  "id" uuid default gen_random_uuid() not null,
  "round_id" uuid not null,
  "user_id" uuid not null,
  "strokes_over_par_round" numeric(4,1) not null,
  "delta_vs_handicap_expected" numeric(4,1) not null,
  "delta_vs_target_handicap" numeric(4,1),
  "holes_played" integer not null,
  "par_cancha" integer not null,
  "handicap_at_time" numeric(4,1),
  "target_at_time" numeric(4,1),
  "computed_at" timestamp with time zone default now() not null
);
create table public."round_watchers" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "ronda_codigo" text not null,
  "created_at" timestamp with time zone default now(),
  "push_subscription_id" uuid
);
create table public."rounds" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "tournament_id" uuid not null,
  "player_id" uuid not null,
  "status" text default 'in_progress'::text not null,
  "total_gross" integer default 0,
  "total_net" integer default 0,
  "total_points" integer default 0,
  "started_at" timestamp with time zone default now(),
  "closed_at" timestamp with time zone,
  "round_number" integer default 1
);
create table public."score_audit_log" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "hole_score_id" uuid not null,
  "changed_by" uuid,
  "previous_value" integer,
  "new_value" integer,
  "reason" text not null,
  "created_at" timestamp with time zone default now()
);
create table public."taiger_feedback" (
  "id" uuid default gen_random_uuid() not null,
  "session_id" uuid not null,
  "user_id" uuid not null,
  "rating" integer not null,
  "comment" text,
  "created_at" timestamp with time zone default now() not null
);
create table public."taiger_message_feedback" (
  "id" uuid default gen_random_uuid() not null,
  "session_id" uuid not null,
  "user_id" uuid not null,
  "message_key" text not null,
  "vote" smallint not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);
create table public."taiger_recommendations" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid not null,
  "session_id" uuid,
  "recommendation" text not null,
  "category" text not null,
  "focus_area" text not null,
  "status" text default 'active'::text not null,
  "score_before" numeric,
  "score_after" numeric,
  "created_at" timestamp with time zone default now() not null,
  "resolved_at" timestamp with time zone
);
create table public."taiger_sessions" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "session_type" text not null,
  "tournament_id" uuid,
  "ronda_libre_id" uuid,
  "messages" jsonb default '[]'::jsonb,
  "techniques_assigned" jsonb default '[]'::jsonb,
  "mental_notes" text,
  "next_focus" text,
  "created_at" timestamp with time zone default now(),
  "rating" integer,
  "is_primary" boolean default false not null,
  "updated_at" timestamp with time zone default now() not null
);
create table public."timba_probadores" (
  "user_id" uuid not null,
  "creado_en" timestamp with time zone default now() not null
);
create table public."torneos_dos_formatos" (
  "id" uuid default gen_random_uuid() not null,
  "slug" text not null,
  "nombre" text not null,
  "organizer_id" uuid not null,
  "torneo_primero" uuid not null,
  "torneo_segundo" uuid not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_bracket_matches" (
  "id" uuid default gen_random_uuid() not null,
  "tournament_id" uuid not null,
  "ronda" smallint not null,
  "posicion" smallint not null,
  "player_a_id" uuid,
  "player_b_id" uuid,
  "siembra_a" smallint,
  "siembra_b" smallint,
  "group_id" uuid,
  "ganador_player_id" uuid,
  "decision" text,
  "resultado" text,
  "decidido_at" timestamp with time zone,
  "decidido_por" uuid,
  "plazo" date,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_draft_collaborators" (
  "draft_id" uuid not null,
  "user_id" uuid not null,
  "role" text not null,
  "added_by" uuid not null,
  "added_at" timestamp with time zone default now() not null
);
create table public."tournament_draft_events" (
  "id" uuid default gen_random_uuid() not null,
  "draft_id" uuid not null,
  "actor_id" uuid not null,
  "config_partial" jsonb not null,
  "config_before" jsonb,
  "source" text not null,
  "ai_message" text,
  "ai_explanation" text,
  "ai_cost_usd" numeric(8,5),
  "ai_latency_ms" integer,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_draft_share_tokens" (
  "token" text not null,
  "draft_id" uuid not null,
  "created_by" uuid not null,
  "expires_at" timestamp with time zone not null,
  "consumed_at" timestamp with time zone,
  "consumed_by" uuid,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_drafts" (
  "id" uuid default gen_random_uuid() not null,
  "owner_id" uuid not null,
  "name" text,
  "config" jsonb default '{}'::jsonb not null,
  "status" text default 'draft'::text not null,
  "version" integer default 1 not null,
  "tournament_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "pending_tournament_id" uuid
);
create table public."tournament_group_players" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "group_id" uuid,
  "player_id" uuid,
  "jugador_ronda_id" uuid
);
create table public."tournament_groups" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "tournament_id" uuid,
  "name" text not null,
  "tee_time" timestamp with time zone,
  "ronda_libre_id" uuid,
  "sort_order" integer default 0,
  "created_at" timestamp with time zone default now(),
  "handicap_comite" smallint,
  "anotador_user_id" uuid,
  "valor_en_copa" smallint default 1 not null,
  "es_capitanes" boolean default false not null
);
create table public."tournament_members" (
  "tournament_id" uuid not null,
  "user_id" uuid not null,
  "role" text not null,
  "added_by" uuid,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_prizes" (
  "id" uuid default gen_random_uuid() not null,
  "tournament_id" uuid not null,
  "type" text not null,
  "description" text not null,
  "category_id" uuid,
  "position" integer,
  "hole_number" integer,
  "awarded_to" uuid,
  "created_at" timestamp with time zone default now() not null,
  "kind" text
);
create table public."tournament_roles" (
  "role" text not null,
  "permissions" public.tournament_permission[] not null
);
create table public."tournament_rounds" (
  "id" uuid default gen_random_uuid() not null,
  "tournament_id" uuid not null,
  "round_number" integer not null,
  "date" date,
  "course_id" uuid,
  "hole_count" integer not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_templates" (
  "id" uuid default gen_random_uuid() not null,
  "owner_id" uuid,
  "name" text not null,
  "config" jsonb not null,
  "is_global" boolean default false not null,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournament_watchers" (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "push_subscription_id" uuid,
  "tournament_id" uuid not null,
  "player_id" uuid,
  "group_id" uuid,
  "target" uuid generated always as (COALESCE(player_id, group_id, tournament_id)) stored,
  "created_at" timestamp with time zone default now() not null
);
create table public."tournaments" (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "name" text not null,
  "slug" text not null,
  "organizer_id" uuid not null,
  "course_name" text,
  "date_start" date not null,
  "date_end" date,
  "format" text default 'stroke_play'::text not null,
  "hole_count" integer default 18 not null,
  "use_handicap" boolean default true,
  "status" text default 'draft'::text not null,
  "cover_image_url" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "slope_rating" integer default 113,
  "course_rating" numeric(4,1),
  "course_id" uuid,
  "tees" text default 'blanco'::text,
  "modo_juego" text default 'gross'::text,
  "afecta_estadisticas" boolean default true,
  "codigo" text,
  "total_rounds" integer default 1,
  "custom_stroke_index" jsonb,
  "course_snapshot" jsonb,
  "formato_juego" text default 'stroke_play'::text not null,
  "es_demo" boolean default false not null,
  "hcp_calc_mode" text default 'whs'::text not null,
  "team_config" jsonb,
  "max_players" integer,
  "description" text,
  "hcp_pct" smallint default 100 not null,
  "aviso_cierre_enviado_at" timestamp with time zone,
  "cerrado_automaticamente_at" timestamp with time zone,
  "cierre_automatico" boolean default true not null,
  "hoyo_inicio" smallint default 1 not null,
  "first_tee_time" text,
  "stableford_points" jsonb,
  "bracket_mode" text,
  "desempate" text default 'ultimos_hoyos'::text
);
-- ===== 5. funciones =====
CREATE OR REPLACE FUNCTION public.add_tournament_member(p_tournament_id uuid, p_user_id uuid, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_torneos uuid[] := public.tournament_member_scope(p_tournament_id);
  v_nuevos public.tournament_permission[];
BEGIN
  SELECT r.permissions INTO v_nuevos FROM public.tournament_roles r WHERE r.role = p_role AND r.role <> 'owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023', HINT = 'rol_invalido';
  END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = '22023', HINT = 'usuario_no_existe';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = ANY (v_torneos) AND t.organizer_id = p_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'es_el_dueno';
  END IF;
  -- Anti-escalada: nadie da (ni cambia a alguien que tiene) permisos que él no tiene.
  IF EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid)
    LEFT JOIN public.tournament_access_of(u.tid, v_uid) mio ON true
    LEFT JOIN public.tournament_members m ON m.tournament_id = u.tid AND m.user_id = p_user_id
    LEFT JOIN public.tournament_roles actual ON actual.role = m.role
    WHERE mio.permissions IS NULL OR NOT v_nuevos <@ mio.permissions OR NOT COALESCE(actual.permissions <@ mio.permissions, true)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'rol_superior';
  END IF;
  -- Tope: 4 personas contando al dueño. Un cambio de rol de quien ya es miembro no suma.
  IF EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid)
    WHERE NOT EXISTS (SELECT 1 FROM public.tournament_members m WHERE m.tournament_id = u.tid AND m.user_id = p_user_id)
      AND (SELECT count(*) FROM public.tournament_members m WHERE m.tournament_id = u.tid) >= public.tournament_member_cap()
  ) THEN
    RAISE EXCEPTION 'TOPE_ADMINS' USING ERRCODE = '23514', HINT = 'tope_admins';
  END IF;

  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT u.tid, p_user_id, p_role, v_uid FROM unnest(v_torneos) AS u(tid)
  ON CONFLICT (tournament_id, user_id) DO UPDATE SET role = EXCLUDED.role
    WHERE public.tournament_members.role IS DISTINCT FROM EXCLUDED.role;
END;
$function$;
CREATE OR REPLACE FUNCTION public.adjudicacion_automatica_en_contra(p_decision text, p_decidido_por uuid, p_ganador uuid, p_jugador uuid)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(p_decision IN ('walkover', 'retiro') AND p_decidido_por IS NULL
                  AND p_ganador IS NOT NULL AND p_ganador <> p_jugador, false);
$function$;
CREATE OR REPLACE FUNCTION public.adjudicar_con_la_tarjeta(p_match_id uuid, p_ganador uuid, p_decision text, p_resultado text, p_ronda_id uuid, p_huella text, p_por uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t      uuid;
  v_m      public.tournament_bracket_matches%ROWTYPE;
  v_card   uuid;
  v_estado text;
BEGIN
  IF p_ronda_id IS NULL OR p_ganador IS NULL OR p_huella IS NULL OR p_por IS NULL THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: falta la tarjeta, la huella, el ganador o quién decide' USING ERRCODE = '22023';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('desempate', 'jugado', 'comite') THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: decisión inválida (%)', COALESCE(p_decision, 'null') USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF v_m.group_id IS NULL THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: el cruce no tiene tarjeta' USING ERRCODE = 'P0003';
  END IF;
  SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_m.group_id;
  IF v_card IS DISTINCT FROM p_ronda_id THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta no es la del cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT estado INTO v_estado FROM public.rondas_libres WHERE id = v_card FOR SHARE;
  IF v_estado IS NULL OR v_estado = 'en_curso' THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta del cruce no está cerrada' USING ERRCODE = 'P0003';
  END IF;
  IF public.huella_de_la_tarjeta(v_card) IS DISTINCT FROM p_huella THEN
    RAISE EXCEPTION 'adjudicar_con_la_tarjeta: la tarjeta cambió desde que se leyó' USING ERRCODE = 'P0003', DETAIL = 'huella';
  END IF;
  RETURN public.avanzar_llave(p_match_id, p_ganador, p_decision,
                              CASE WHEN p_decision = 'jugado' THEN p_resultado END, p_por);
END;
$function$;
CREATE OR REPLACE FUNCTION public.adjudicar_por_retiro(p_match_id uuid, p_retirado uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t        uuid;
  v_m        public.tournament_bracket_matches%ROWTYPE;
  v_rival    uuid;
  v_st_ret   text;
  v_st_rival text;
  v_card     uuid;
  v_decision text;
  v_res      jsonb;
BEGIN
  IF p_retirado IS NULL THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: falta el retirado' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF p_retirado IS DISTINCT FROM v_m.player_a_id AND p_retirado IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'adjudicar_por_retiro: el retirado no juega este cruce' USING ERRCODE = '22023';
  END IF;
  IF v_m.ganador_player_id IS NOT NULL THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', v_m.decision, 'motivo', 'decidido');
  END IF;
  v_rival := CASE WHEN p_retirado = v_m.player_a_id THEN v_m.player_b_id ELSE v_m.player_a_id END;
  IF v_rival IS NULL THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'espera-rival');
  END IF;

  SELECT status INTO v_st_ret FROM public.players WHERE id = p_retirado FOR SHARE;
  SELECT status INTO v_st_rival FROM public.players WHERE id = v_rival FOR SHARE;
  IF v_st_ret IS NOT DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'compite');
  END IF;
  IF v_st_rival IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('adjudicado', false, 'decision', NULL, 'motivo', 'los-dos');
  END IF;

  IF v_m.group_id IS NOT NULL THEN
    SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_m.group_id;
  END IF;
  IF v_card IS NOT NULL THEN
    PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
  END IF;
  v_decision := CASE WHEN v_card IS NOT NULL AND public.tarjeta_jugada(v_card) THEN 'retiro' ELSE 'walkover' END;
  v_res := public.avanzar_llave(p_match_id, v_rival, v_decision, NULL, NULL);
  RETURN v_res || jsonb_build_object('adjudicado', true, 'decision', v_decision, 'motivo', NULL);
END;
$function$;
CREATE OR REPLACE FUNCTION public.aprobar_en_juego_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated', 'service_role')
     AND NEW.status = 'approved'
     -- Mover el tournament_id también cuenta: sacar al inscrito a un torneo abierto, aprobarlo y devolverlo
     -- aprobado sería el mismo atajo en tres pasos.
     AND (OLD.status IS DISTINCT FROM 'approved' OR NEW.tournament_id IS DISTINCT FROM OLD.tournament_id)
     AND COALESCE(public.torneo_con_grupos_fijos(NEW.tournament_id), false) THEN
    RAISE EXCEPTION 'El torneo ya empezó: asigna al jugador a un grupo para sumarlo'
      USING ERRCODE = 'P0001', HINT = 'grupos_fijos';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.armar_llave(p_torneo uuid, p_filas jsonb, p_grupos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_modo    text;
  v_viejos  uuid[];
  v_grupo   jsonb;
  v_fila    jsonb;
  v_id      uuid;
  v_mapa    jsonb := '{}'::jsonb;
  v_cruces  integer;
  v_grupos  integer := 0;
  v_ajeno   uuid;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  SELECT t.bracket_mode INTO v_modo FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'armar_llave: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Las filas de los grupos del torneo, bajo candado ANTES del predicado: el inicio enlaza la tarjeta de cada grupo
  -- (UPDATE de ronda_libre_id) y con eso el torneo pasa a «grupos fijos»; sin este FOR UPDATE, un inicio en curso
  -- podría no verse todavía y la llave se re-armaría sobre grupos que ya tienen tarjeta. ORDER BY id: el mismo orden
  -- de bloqueo en cada llamada (dos armados a la vez no se cruzan en deadlock).
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'armar_llave: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;
  IF v_modo IS DISTINCT FROM 'single_elimination' THEN
    RAISE EXCEPTION 'armar_llave: el torneo no se juega con llave' USING ERRCODE = 'P0003';
  END IF;

  -- ── Forma de la entrada ───────────────────────────────────────────────────────────────────────────────────
  IF jsonb_typeof(p_filas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_filas) = 0
     OR jsonb_typeof(p_grupos) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'armar_llave: p_filas y p_grupos van como arreglos (p_filas con al menos un cruce)' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_filas) f
              WHERE jsonb_typeof(f) <> 'object'
                 OR jsonb_typeof(f->'ronda') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(f->'posicion') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(f->'player_a_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'player_b_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'siembra_a') NOT IN ('number', 'null')
                 OR jsonb_typeof(f->'siembra_b') NOT IN ('number', 'null')
                 OR jsonb_typeof(f->'ganador_player_id') NOT IN ('string', 'null')
                 OR jsonb_typeof(f->'decision') NOT IN ('string', 'null')
                 -- Antes de iniciar solo hay byes: ningún otro resultado se arma.
                 OR COALESCE(f->>'decision', 'bye') <> 'bye') THEN
    RAISE EXCEPTION 'armar_llave: p_filas mal formado' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_grupos) g
              WHERE jsonb_typeof(g) <> 'object'
                 OR jsonb_typeof(g->'posicion') IS DISTINCT FROM 'number'
                 OR jsonb_typeof(g->'nombre') IS DISTINCT FROM 'string' OR btrim(g->>'nombre') = ''
                 OR jsonb_typeof(g->'sort_order') IS DISTINCT FROM 'number')
     OR (SELECT count(*) FROM jsonb_array_elements(p_grupos))
        <> (SELECT count(DISTINCT g->>'posicion') FROM jsonb_array_elements(p_grupos) g) THEN
    RAISE EXCEPTION 'armar_llave: p_grupos mal formado o con posiciones repetidas' USING ERRCODE = '22023';
  END IF;
  -- Un grupo por cada match de ronda 1 (dos jugadores, sin decisión) y ninguno más.
  IF (SELECT count(*) FROM jsonb_array_elements(p_grupos)) <> (
       SELECT count(*) FROM jsonb_array_elements(p_filas) f
        WHERE (f->>'ronda')::int = 1 AND f->>'player_a_id' IS NOT NULL AND f->>'player_b_id' IS NOT NULL
          AND f->>'decision' IS NULL)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_grupos) g
                 WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_filas) f
                                    WHERE (f->>'ronda')::int = 1 AND (f->>'posicion')::int = (g->>'posicion')::int
                                      AND f->>'player_a_id' IS NOT NULL AND f->>'player_b_id' IS NOT NULL
                                      AND f->>'decision' IS NULL)) THEN
    RAISE EXCEPTION 'armar_llave: cada match de ronda 1 lleva su grupo, y solo ellos' USING ERRCODE = '22023';
  END IF;
  -- Los jugadores de la llave son aprobados del torneo (el guard ya exige que sean del torneo).
  IF EXISTS (SELECT 1
               FROM jsonb_array_elements(p_filas) f
              CROSS JOIN LATERAL (VALUES (f->>'player_a_id'), (f->>'player_b_id')) AS l(id)
              WHERE l.id IS NOT NULL
                AND NOT EXISTS (SELECT 1 FROM public.players p
                                 WHERE p.id = l.id::uuid AND p.tournament_id = p_torneo AND p.status = 'approved')) THEN  -- = INSCRITO_APROBADO_STATUS (tournament-status.ts)
    RAISE EXCEPTION 'armar_llave: un jugador de la llave no es un aprobado del torneo' USING ERRCODE = '22023';
  END IF;

  -- ── Reemplazo ─────────────────────────────────────────────────────────────────────────────────────────────
  SELECT COALESCE(array_agg(m.group_id), '{}') INTO v_viejos
    FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_torneo AND m.group_id IS NOT NULL;
  DELETE FROM public.tournament_bracket_matches WHERE tournament_id = p_torneo;
  DELETE FROM public.tournament_groups WHERE id = ANY (v_viejos) AND tournament_id = p_torneo;

  -- Un jugador de la llave no puede quedar además en otro grupo del torneo (un jugador = un grupo).
  SELECT gp.player_id INTO v_ajeno
    FROM public.tournament_group_players gp
    JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_torneo
   WHERE gp.player_id IN (SELECT (f->>'player_a_id')::uuid FROM jsonb_array_elements(p_filas) f
                           UNION SELECT (f->>'player_b_id')::uuid FROM jsonb_array_elements(p_filas) f)
   LIMIT 1;
  IF v_ajeno IS NOT NULL THEN
    RAISE EXCEPTION 'armar_llave: el jugador % ya está en otro grupo del torneo', v_ajeno USING ERRCODE = '23505';
  END IF;

  FOR v_grupo IN SELECT g FROM jsonb_array_elements(p_grupos) g LOOP
    SELECT f INTO v_fila FROM jsonb_array_elements(p_filas) f
     WHERE (f->>'ronda')::int = 1 AND (f->>'posicion')::int = (v_grupo->>'posicion')::int;
    INSERT INTO public.tournament_groups (tournament_id, name, sort_order)
    VALUES (p_torneo, btrim(v_grupo->>'nombre'), (v_grupo->>'sort_order')::int)
    RETURNING id INTO v_id;
    INSERT INTO public.tournament_group_players (group_id, player_id)
    VALUES (v_id, (v_fila->>'player_a_id')::uuid), (v_id, (v_fila->>'player_b_id')::uuid);
    v_mapa := v_mapa || jsonb_build_object(v_grupo->>'posicion', v_id);
    v_grupos := v_grupos + 1;
  END LOOP;

  INSERT INTO public.tournament_bracket_matches
    (tournament_id, ronda, posicion, player_a_id, player_b_id, siembra_a, siembra_b, ganador_player_id, decision,
     decidido_at, group_id)
  SELECT p_torneo, x.ronda, x.posicion, x.player_a_id, x.player_b_id, x.siembra_a, x.siembra_b, x.ganador_player_id,
         x.decision, CASE WHEN x.decision IS NOT NULL THEN now() END,
         CASE WHEN x.ronda = 1 THEN (v_mapa->>(x.posicion::text))::uuid END
    FROM jsonb_to_recordset(p_filas) AS x(ronda smallint, posicion smallint, player_a_id uuid, player_b_id uuid,
                                          siembra_a smallint, siembra_b smallint, ganador_player_id uuid, decision text);
  GET DIAGNOSTICS v_cruces = ROW_COUNT;

  RETURN jsonb_build_object('cruces', v_cruces, 'grupos', v_grupos);
END;
$function$;
CREATE OR REPLACE FUNCTION public.asegurar_tarjeta_vigente(p_tournament_id uuid, p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_tstatus  text;
  v_total    integer;
  v_pstatus  text;
  v_vigente  integer;
  v_round_id uuid;
BEGIN
  -- Mismo lock que enroll_player: serializa con las altas del torneo.
  SELECT status, coalesce(total_rounds, 1) INTO v_tstatus, v_total FROM tournaments WHERE id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'tournament_not_found');
  END IF;

  SELECT status INTO v_pstatus FROM players WHERE id = p_player_id AND tournament_id = p_tournament_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'player_not_found');
  END IF;
  -- WD/DQ (o pendiente) no juegan: sin tarjeta.
  IF v_pstatus IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'player_not_active');
  END IF;
  -- Torneo finalizado (= FINALIZADO_STATUSES de src/golf/tournament-live-status.ts; lo vigila un canario).
  IF v_tstatus IN ('closed', 'published', 'finished') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'tournament_closed');
  END IF;

  -- Ronda vigente = la mayor con tarjetas (la misma regla que startNextRound). Sin tarjetas: la 1.
  SELECT max(round_number) INTO v_vigente FROM rounds WHERE tournament_id = p_tournament_id;
  v_vigente := coalesce(v_vigente, 1);

  SELECT id INTO v_round_id FROM rounds
  WHERE tournament_id = p_tournament_id AND player_id = p_player_id AND round_number = v_vigente;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'round_id', v_round_id, 'round_number', v_vigente, 'creada', false);
  END IF;

  -- ENTRE RONDAS (la vigente ya cerrada y queda una siguiente) no se crea nada: una tarjeta abierta ahí
  -- bloquearía "abrir la ronda siguiente", y startNextRound crea la de la siguiente para cada jugador aprobado.
  -- En la ÚLTIMA ronda (o un torneo de una ronda) sí se crea aunque las demás tarjetas estén cerradas: si no, el
  -- jugador agregado tarde quedaba sin tarjeta para siempre.
  -- "En juego" = alguna tarjeta ABIERTA de un jugador APROBADO (= contarTarjetasEnJuego de
  -- src/lib/data/tournaments/siguiente-ronda.ts). La tarjeta abierta de un retirado (WD) o descalificado (DQ) no
  -- cuenta: retirarse no la cierra (se preserva tal cual) y no puede dejar la ronda "en juego" para siempre.
  -- Estados de tarjeta cerrada = CLOSED_ROUND_STATUSES de src/golf/tournament-rounds.ts (canario).
  -- Nunca se crean tarjetas de rondas ANTERIORES que el jugador no jugó.
  IF v_vigente < v_total
     AND EXISTS (SELECT 1 FROM rounds WHERE tournament_id = p_tournament_id)
     AND NOT EXISTS (
       SELECT 1 FROM rounds r
       JOIN players pl ON pl.id = r.player_id
       WHERE r.tournament_id = p_tournament_id AND r.round_number = v_vigente
         AND r.status NOT IN ('closed', 'official')
         AND pl.status = 'approved'
     ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'round_not_in_play', 'round_number', v_vigente);
  END IF;

  INSERT INTO rounds (tournament_id, player_id, round_number, status)
  VALUES (p_tournament_id, p_player_id, v_vigente, 'in_progress')
  ON CONFLICT (tournament_id, player_id, round_number) DO NOTHING
  RETURNING id INTO v_round_id;

  IF v_round_id IS NULL THEN
    SELECT id INTO v_round_id FROM rounds
    WHERE tournament_id = p_tournament_id AND player_id = p_player_id AND round_number = v_vigente;
    RETURN jsonb_build_object('ok', true, 'round_id', v_round_id, 'round_number', v_vigente, 'creada', false);
  END IF;
  RETURN jsonb_build_object('ok', true, 'round_id', v_round_id, 'round_number', v_vigente, 'creada', true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.avanzar_llave(p_match_id uuid, p_ganador uuid, p_decision text, p_resultado text, p_por uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t uuid;
  v_m public.tournament_bracket_matches%ROWTYPE;
  v_s public.tournament_bracket_matches%ROWTYPE;
  v_siembra smallint;
  v_lado_a boolean;
  v_cambio boolean := false;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('jugado', 'walkover', 'retiro', 'desempate', 'comite') THEN
    RAISE EXCEPTION 'avanzar_llave: decisión inválida (%)', COALESCE(p_decision, 'null') USING ERRCODE = '22023';
  END IF;
  IF p_ganador IS NULL THEN
    RAISE EXCEPTION 'avanzar_llave: falta el ganador' USING ERRCODE = '22023';
  END IF;
  -- 'comite' lo asigna solo el organizador (D1): sin quién decidió no es del comité.
  IF p_decision = 'comite' AND p_por IS NULL THEN
    RAISE EXCEPTION 'avanzar_llave: comite sin quién decidió' USING ERRCODE = '22023';
  END IF;

  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF p_ganador IS DISTINCT FROM v_m.player_a_id AND p_ganador IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'avanzar_llave: el ganador no juega este cruce' USING ERRCODE = '22023';
  END IF;

  IF v_m.ganador_player_id IS NULL THEN
    -- Toda decisión exige a los dos jugadores (CHECK decidido_con_rival): un cruce desierto son dos adjudicaciones.
    IF v_m.player_a_id IS NULL OR v_m.player_b_id IS NULL THEN
      RAISE EXCEPTION 'avanzar_llave: % sin rival', p_decision USING ERRCODE = '22023';
    END IF;
    UPDATE public.tournament_bracket_matches
       SET ganador_player_id = p_ganador, decision = p_decision, resultado = p_resultado,
           decidido_at = now(), decidido_por = p_por
     WHERE id = p_match_id;
    v_cambio := true;
  ELSIF v_m.ganador_player_id <> p_ganador THEN
    RAISE EXCEPTION 'avanzar_llave: el cruce ya tiene otro ganador' USING ERRCODE = 'P0003';
  END IF;

  SELECT * INTO v_s FROM public.tournament_bracket_matches
   WHERE tournament_id = v_m.tournament_id AND ronda = v_m.ronda + 1 AND posicion = v_m.posicion / 2
   FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
                WHERE tournament_id = v_m.tournament_id AND ronda > v_m.ronda) THEN
      RAISE EXCEPTION 'avanzar_llave: llave inconsistente, falta el cruce siguiente' USING ERRCODE = 'P0003';
    END IF;
    RETURN jsonb_build_object('cruce_siguiente', NULL, 'completo', false, 'cambio', v_cambio);
  END IF;

  v_siembra := CASE WHEN p_ganador = v_m.player_a_id THEN v_m.siembra_a ELSE v_m.siembra_b END;
  v_lado_a := v_m.posicion % 2 = 0;
  IF v_lado_a THEN
    IF v_s.player_a_id IS NULL THEN
      -- Defensa: un cruce decidido no recibe jugador (el CHECK ya lo impide; esto da el error claro).
      IF v_s.ganador_player_id IS NOT NULL THEN
        RAISE EXCEPTION 'avanzar_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_a_id = p_ganador, siembra_a = v_siembra WHERE id = v_s.id;
      v_s.player_a_id := p_ganador;
      v_cambio := true;
    ELSIF v_s.player_a_id <> p_ganador THEN
      RAISE EXCEPTION 'avanzar_llave: el lado del cruce siguiente ya tiene otro jugador' USING ERRCODE = 'P0003';
    END IF;
  ELSE
    IF v_s.player_b_id IS NULL THEN
      -- Defensa: un cruce decidido no recibe jugador (el CHECK ya lo impide; esto da el error claro).
      IF v_s.ganador_player_id IS NOT NULL THEN
        RAISE EXCEPTION 'avanzar_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_b_id = p_ganador, siembra_b = v_siembra WHERE id = v_s.id;
      v_s.player_b_id := p_ganador;
      v_cambio := true;
    ELSIF v_s.player_b_id <> p_ganador THEN
      RAISE EXCEPTION 'avanzar_llave: el lado del cruce siguiente ya tiene otro jugador' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  RETURN jsonb_build_object('cruce_siguiente', v_s.id,
                            'completo', v_s.player_a_id IS NOT NULL AND v_s.player_b_id IS NOT NULL,
                            'cambio', v_cambio);
END;
$function$;
CREATE OR REPLACE FUNCTION public.backfill_handicap_de_inscripcion()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  n integer;
BEGIN
  UPDATE public.ronda_libre_jugadores rlj
     SET handicap_de_inscripcion = true
   WHERE rlj.handicap IS NOT NULL
     AND NOT rlj.handicap_de_inscripcion
     AND EXISTS (SELECT 1 FROM public.tournament_group_players tgp WHERE tgp.jugador_ronda_id = rlj.id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$function$;
CREATE OR REPLACE FUNCTION public.bloquear_llave(p_tournament_id uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('tournament_bracket_matches:' || p_tournament_id::text, 0));
$function$;
CREATE OR REPLACE FUNCTION public.borrar_grupo_en_juego(p_tournament_id uuid, p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_tstatus text;
  v_rondas  integer;
  v_card    uuid;
  v_estado  text;
  v_n       integer;
BEGIN
  IF p_tournament_id IS NULL OR p_group_id IS NULL THEN
    RAISE EXCEPTION 'borrar_grupo_en_juego: p_tournament_id y p_group_id son obligatorios';
  END IF;

  -- ── Locks 0-2: llave y torneo ─────────────────────────────────────────────────────────────────────────────
  PERFORM public.bloquear_llave(p_tournament_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, COALESCE(t.total_rounds, 1) INTO v_tstatus, v_rondas
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'borrar_grupo_en_juego: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego');
  END IF;
  IF v_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas');
  END IF;
  -- Con llave armada, los grupos son sus cruces: los crea ella.
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_tournament_id) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupos-de-la-llave');
  END IF;

  SELECT g.ronda_libre_id INTO v_card
    FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-no-existe');
  END IF;

  -- ── Lock 3: su tarjeta, sus filas y su equipo ─────────────────────────────────────────────────────────────
  IF v_card IS NOT NULL THEN
    SELECT rl.estado INTO v_estado FROM public.rondas_libres rl WHERE rl.id = v_card FOR UPDATE;
    PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card ORDER BY j.id FOR UPDATE;
    PERFORM 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_card ORDER BY re.id FOR UPDATE;
  END IF;

  -- ── Vacío, bajo lock ──────────────────────────────────────────────────────────────────────────────────────
  IF EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id)
     OR (v_card IS NOT NULL AND EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card)) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-jugadores');
  END IF;
  IF v_card IS NOT NULL THEN
    IF v_estado IS DISTINCT FROM 'en_curso' THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-cerrada');
    END IF;
    IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = v_card AND rl.reglas_juego IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden x WHERE x.ronda_id = v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-con-timba');
    END IF;
    -- Rastro de juego sin filas de jugador (golpes o drives de equipo, golpes tardíos): fuente única de main
    -- (20261209120000). No debería existir; si existe, no se borra.
    IF public.tarjeta_jugada(v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-golpes');
    END IF;
    -- `plan_outcomes` suelta la tarjeta con SET NULL, que choca con su CHECK (o borra el rastro): se niega antes.
    IF EXISTS (SELECT 1 FROM public.match_pairings x WHERE x.ronda_id = v_card)
       OR EXISTS (SELECT 1 FROM public.plan_outcomes x WHERE x.ronda_libre_id = v_card) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-datos');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g
                    WHERE g.tournament_id = p_tournament_id AND g.id <> p_group_id AND g.ronda_libre_id IS NOT NULL) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'unica-tarjeta');
    END IF;
    -- Una tarjeta compartida por dos grupos sería una corrupción: borrarla dejaría al otro sin tarjeta.
    IF (SELECT count(*) FROM public.tournament_groups g WHERE g.ronda_libre_id = v_card) <> 1 THEN
      RAISE EXCEPTION 'borrar_grupo_en_juego: la tarjeta % es de más de un grupo', v_card;
    END IF;
  END IF;

  -- ── Escrituras: el grupo (suelta la FK sin cascada) y después su tarjeta (arrastra un equipo vacío) ─────────
  -- En un solo bloque: si una FK sin cascada apunta a la tarjeta, no se borra ninguno de los dos.
  BEGIN
    DELETE FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'borrar_grupo_en_juego: el grupo borró % filas', v_n;
    END IF;
    IF v_card IS NOT NULL THEN
      DELETE FROM public.rondas_libres rl WHERE rl.id = v_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'borrar_grupo_en_juego: la tarjeta borró % filas', v_n;
      END IF;
    END IF;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-datos');
  END;

  RETURN jsonb_build_object('ok', true, 'ronda_libre_id', v_card);
END;
$function$;
CREATE OR REPLACE FUNCTION public.borrar_inscrito(p_torneo uuid, p_player uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_en_llave boolean;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  PERFORM 1 FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'borrar_inscrito: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'borrar_inscrito: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;

  PERFORM 1 FROM public.players p WHERE p.id = p_player AND p.tournament_id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('borrado', false, 'llave_desarmada', false);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tournament_bracket_matches m
     WHERE m.tournament_id = p_torneo AND (m.player_a_id = p_player OR m.player_b_id = p_player)
  ) INTO v_en_llave;
  -- Los candados de desarmar_llave son los mismos (advisory de transacción y FOR UPDATE): reentrantes aquí.
  IF v_en_llave THEN
    PERFORM public.desarmar_llave(p_torneo);
  END IF;

  DELETE FROM public.players WHERE id = p_player AND tournament_id = p_torneo;
  RETURN jsonb_build_object('borrado', true, 'llave_desarmada', v_en_llave);
END;
$function$;
CREATE OR REPLACE FUNCTION public.calcular_indice_golfers(p_user_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid            uuid := auth.uid();
  v_differentials  DECIMAL[];
  v_count          INTEGER;
  v_best           INTEGER;
  v_adjustment     NUMERIC;
  v_average        NUMERIC;
  v_index          DECIMAL(4,1);
BEGIN
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR session_user <> 'authenticator'
    OR (v_uid IS NOT NULL AND v_uid = p_user_id)
    OR (v_uid IS NOT NULL AND EXISTS (
      SELECT 1
      FROM ronda_libre_jugadores j
      JOIN rondas_libres r ON r.id = j.ronda_id
      WHERE j.user_id = p_user_id
        AND (
          r.creador_id = v_uid
          OR r.admin_user_id = v_uid
          OR EXISTS (SELECT 1 FROM ronda_libre_jugadores yo WHERE yo.ronda_id = r.id AND yo.user_id = v_uid)
        )
    ))
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN: no puede recalcular el índice de otro jugador' USING ERRCODE = '42501';
  END IF;

  SELECT ARRAY_AGG(diferencial ORDER BY diferencial ASC)
  INTO   v_differentials
  FROM (
    SELECT diferencial
    FROM   historical_rounds
    WHERE  user_id               = p_user_id
      AND  diferencial           IS NOT NULL
      AND  slope_rating          IS NOT NULL
      AND  course_rating         IS NOT NULL
      AND  excluded_from_handicap = FALSE
      AND  (total_gross IS NULL OR holes_played IS NULL OR total_gross >= 3 * holes_played)
    ORDER  BY played_at DESC, created_at DESC NULLS LAST, id DESC
    LIMIT  20
  ) sub;

  v_count := COALESCE(ARRAY_LENGTH(v_differentials, 1), 0);

  IF v_count < 3 THEN
    UPDATE profiles
    SET    indice_golfers            = NULL,
           indice_golfers_updated_at = NOW()
    WHERE  id = p_user_id;
    RETURN NULL;
  END IF;

  v_best := CASE
    WHEN v_count <= 5  THEN 1
    WHEN v_count <= 8  THEN 2
    WHEN v_count <= 11 THEN 3
    WHEN v_count <= 14 THEN 4
    WHEN v_count <= 16 THEN 5
    WHEN v_count <= 18 THEN 6
    WHEN v_count = 19  THEN 7
    ELSE 8
  END;

  v_adjustment := CASE
    WHEN v_count = 3 THEN -2.0
    WHEN v_count = 4 THEN -1.0
    WHEN v_count = 6 THEN -1.0
    ELSE 0
  END;

  SELECT AVG(d)
  INTO   v_average
  FROM   UNNEST(v_differentials[1:v_best]) AS d;

  v_index := ROUND(v_average + v_adjustment, 1);

  UPDATE profiles
  SET    indice_golfers            = v_index,
         indice_golfers_updated_at = NOW()
  WHERE  id = p_user_id;

  RETURN v_index;
END;
$function$;
CREATE OR REPLACE FUNCTION public.cambiar_anotador_de_grupo(p_group_id uuid, p_anotador uuid, p_esperado uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tid uuid;
  v_organizador uuid;
  v_grupo_anotador uuid;
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_admin uuid;
  v_turno integer;
  v_actual uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_anotador IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_anotador) THEN
    RAISE EXCEPTION 'ANOTADOR_INVALIDO' USING ERRCODE = 'P0004';
  END IF;

  SELECT g.tournament_id, t.organizer_id INTO v_tid, v_organizador
  FROM public.tournament_groups g
  INNER JOIN public.tournaments t ON t.id = g.tournament_id
  WHERE g.id = p_group_id;
  IF v_tid IS NULL THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.has_tournament_permission(v_tid, 'play.run') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || v_tid::text, 0));
  SELECT g.anotador_user_id, g.ronda_libre_id INTO v_grupo_anotador, v_ronda_id
  FROM public.tournament_groups g
  WHERE g.id = p_group_id AND g.tournament_id = v_tid
  FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GRUPO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rl.estado, rl.es_demo, rl.admin_mode, rl.admin_user_id, rl.anotador_turno
      INTO v_estado, v_es_demo, v_admin_mode, v_admin, v_turno
    FROM public.rondas_libres rl
    WHERE rl.id = v_ronda_id
    FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
    END IF;
    IF v_es_demo THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
    END IF;
    IF v_estado IS DISTINCT FROM 'en_curso' THEN
      RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
    END IF;
    -- Lo que de verdad decide quién escribe es la tarjeta (sin admin_mode, nadie anota por todos).
    v_actual := CASE WHEN v_admin_mode IS TRUE THEN v_admin END;
  ELSE
    v_actual := v_grupo_anotador;
  END IF;

  -- Control optimista: el panel vio otro anotador (alguien lo cambió entre medio).
  IF p_esperado IS DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'cambio', 'anotador', v_actual, 'turno', v_turno);
  END IF;

  UPDATE public.tournament_groups SET anotador_user_id = p_anotador
  WHERE id = p_group_id AND anotador_user_id IS DISTINCT FROM p_anotador;

  -- Mismo anotador: nada que desactivar, el turno no sube (su cola sigue valiendo).
  IF p_anotador IS NOT DISTINCT FROM v_actual THEN
    RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
  END IF;

  IF v_ronda_id IS NOT NULL THEN
    UPDATE public.rondas_libres
    SET admin_mode = true,
        admin_user_id = p_anotador,
        anotador_turno = anotador_turno + 1,
        -- El saliente pasa a desactivado; el entrante deja de estarlo (A→B→A).
        anotadores_previos = CASE
          WHEN v_actual IS NULL OR v_actual = ANY (array_remove(anotadores_previos, p_anotador))
            THEN array_remove(anotadores_previos, p_anotador)
          ELSE array_append(array_remove(anotadores_previos, p_anotador), v_actual)
        END
    WHERE id = v_ronda_id
    RETURNING anotador_turno INTO v_turno;
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'anotador', p_anotador, 'turno', v_turno);
END;
$function$;
CREATE OR REPLACE FUNCTION public.capitan_de_equipo_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.capitan_player_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.players p
     WHERE p.id = NEW.capitan_player_id
       AND p.tournament_id = NEW.tournament_id
       AND p.category_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'El capitán tiene que ser un jugador de ese equipo'
      USING ERRCODE = 'P0001', HINT = 'capitan_fuera_del_equipo';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.cleanup_old_e2e_runs()
 RETURNS TABLE(timed_out integer, deleted integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_timed_out int;
  v_deleted int;
BEGIN
  -- Marca como timeout los runs activos sin update en >30 min.
  -- Caso típico: workflow cancelado manualmente desde GH UI, callback
  -- perdido por error de red, o crash de runner.
  UPDATE public.e2e_runs
    SET status = 'timeout',
        finished_at = NOW(),
        error_message = COALESCE(error_message, '') ||
          E'\n[cleanup] Run estancado >30min sin update final. Marcado timeout automáticamente.'
    WHERE status IN ('queued', 'running')
      AND started_at < NOW() - INTERVAL '30 minutes';
  GET DIAGNOSTICS v_timed_out = ROW_COUNT;

  -- Borra runs terminales > 90 días. Mantiene historia reciente útil para
  -- diagnóstico, sin acumular gigas en jsonb.
  DELETE FROM public.e2e_runs
    WHERE created_at < NOW() - INTERVAL '90 days'
      AND status IN ('passed', 'failed', 'error', 'cancelled', 'timeout');
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN QUERY SELECT v_timed_out, v_deleted;
END;
$function$;
CREATE OR REPLACE FUNCTION public.colocar_inscrito_en_grupo(p_tournament_id uuid, p_player_id uuid, p_grupo_destino uuid, p_esperado jsonb, p_fila jsonb, p_equipos jsonb, p_politica jsonb, p_borrar_inscrito boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  -- Política del formato.
  v_equipo      boolean;
  v_compartida  boolean;
  v_match       boolean;
  v_pie_ret     boolean;
  v_min         integer;
  v_max         integer;
  v_jpm         integer;
  v_formato     text;
  v_equipos     jsonb := COALESCE(p_equipos, '[]'::jsonb);
  v_card        uuid;
  v_fmt         text;
  v_total_rondas integer;
  -- Estado bajo lock.
  v_tstatus     text;
  v_max_players integer;
  v_status      text;
  v_user_id     uuid;
  v_estado      text;   -- compite | retirado | sin-aprobar
  v_op          text;
  v_origen      uuid;
  v_o_card      uuid;
  v_d_card      uuid;
  v_cards       uuid[];
  v_grupos      uuid[];
  v_jrid        uuid;
  v_ins_golpes  boolean := false;
  v_o_miembros  integer := 0;
  v_o_filas     integer := 0;
  v_o_golpes    boolean := false;
  v_d_miembros  integer := 0;
  v_d_filas     integer := 0;
  v_d_golpes    boolean := false;
  v_quedan      integer;
  v_filas_q     integer;
  v_sale_m      integer;
  v_sale_f      integer;
  v_aprobado    boolean := false;
  v_retirados   integer := 0;
  v_ret_gp      uuid[];
  v_ret_jr      uuid[];
  v_eq_creado   boolean := false;
  v_eq_borrado  boolean := false;
  v_equipo_id   uuid;
  v_n           integer;
  v_e           jsonb;
  v_k           text;
  v_r           jsonb;
  c_fuera       CONSTANT text[] := ARRAY['withdrawn', 'disqualified'];  -- = JUGADOR_FUERA_STATUSES (tournament-status.ts)
BEGIN
  -- ── Forma de los parámetros ───────────────────────────────────────────────────────────────────────────────
  IF p_tournament_id IS NULL OR p_player_id IS NULL OR p_borrar_inscrito IS NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_tournament_id, p_player_id y p_borrar_inscrito son obligatorios';
  END IF;
  IF (p_grupo_destino IS NULL) <> p_borrar_inscrito THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: sin grupo destino solo se borra (y borrar no lleva destino)';
  END IF;
  IF jsonb_typeof(p_politica) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_politica->'formato') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_politica->'equipo') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'bola_compartida') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'match_play') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'al_pie_con_retirado') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_politica->'jugadores_por_match') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_politica->'jugadores_por_equipo') NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica mal formada';
  END IF;
  v_formato    := p_politica->>'formato';
  v_equipo     := (p_politica->>'equipo')::boolean;
  v_compartida := (p_politica->>'bola_compartida')::boolean;
  v_match      := (p_politica->>'match_play')::boolean;
  v_pie_ret    := (p_politica->>'al_pie_con_retirado')::boolean;
  v_jpm        := (p_politica->>'jugadores_por_match')::integer;
  IF v_equipo THEN
    IF jsonb_typeof(p_politica->'jugadores_por_equipo'->'min') IS DISTINCT FROM 'number'
       OR jsonb_typeof(p_politica->'jugadores_por_equipo'->'max') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica de equipo sin jugadores_por_equipo';
    END IF;
    v_min := (p_politica->'jugadores_por_equipo'->>'min')::integer;
    v_max := (p_politica->'jugadores_por_equipo'->>'max')::integer;
  ELSIF jsonb_typeof(p_politica->'jugadores_por_equipo') <> 'null' THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: jugadores_por_equipo fuera de un formato por equipos';
  END IF;
  IF COALESCE(v_formato, '') = '' OR v_jpm IS NULL OR v_jpm < 1 OR (v_equipo AND (v_min < 1 OR v_max < v_min))
     OR (v_compartida AND NOT v_equipo) OR (v_match AND v_equipo) OR (v_pie_ret AND NOT v_compartida) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica incoherente';
  END IF;
  IF jsonb_typeof(v_equipos) <> 'array' THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos debe ser array';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_equipos) e
              WHERE jsonb_typeof(e) <> 'object' OR NOT (e ? 'group_id') OR NOT (e ? 'handicap_equipo')
                 OR NOT (e ? 'handicap_equipo_juego')
                 OR jsonb_typeof(e->'group_id') <> 'string'
                 OR jsonb_typeof(e->'handicap_equipo') NOT IN ('number', 'null')
                 OR jsonb_typeof(e->'handicap_equipo_juego') NOT IN ('number', 'null'))
     OR (SELECT count(*) FROM jsonb_array_elements(v_equipos))
        <> (SELECT count(DISTINCT e->>'group_id') FROM jsonb_array_elements(v_equipos) e) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos mal formado o con grupos repetidos';
  END IF;
  IF p_fila IS NOT NULL AND (
       jsonb_typeof(p_fila) <> 'object'
       OR jsonb_typeof(p_fila->'nombre') IS DISTINCT FROM 'string' OR btrim(p_fila->>'nombre') = ''
       OR (p_fila ? 'handicap' AND jsonb_typeof(p_fila->'handicap') NOT IN ('number', 'null'))
       OR (p_fila ? 'handicap_de_inscripcion' AND jsonb_typeof(p_fila->'handicap_de_inscripcion') <> 'boolean')
       OR (p_fila ? 'tees' AND jsonb_typeof(p_fila->'tees') NOT IN ('string', 'null'))
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_fila) k WHERE k NOT IN ('nombre', 'handicap', 'handicap_de_inscripcion', 'tees'))) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_fila mal formada';
  END IF;
  IF jsonb_typeof(p_esperado) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_esperado->'inscrito') IS DISTINCT FROM 'object'
     OR NOT (p_esperado->'inscrito' ? 'status') OR NOT (p_esperado->'inscrito' ? 'handicap')
     OR NOT (p_esperado->'inscrito' ? 'grupo') OR NOT (p_esperado->'inscrito' ? 'tee_id')
     OR NOT (p_esperado->'inscrito' ? 'genero') OR NOT (p_esperado->'inscrito' ? 'category_id')
     OR jsonb_typeof(p_esperado->'grupos') IS DISTINCT FROM 'array'
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_esperado->'grupos') g
                 WHERE jsonb_typeof(g) <> 'object' OR jsonb_typeof(g->'group_id') IS DISTINCT FROM 'string'
                    OR jsonb_typeof(g->'ronda_libre_id') NOT IN ('string', 'null')
                    OR jsonb_typeof(g->'jugadores') IS DISTINCT FROM 'array'
                    OR EXISTS (SELECT 1 FROM jsonb_array_elements(g->'jugadores') j
                                WHERE jsonb_typeof(j) <> 'object' OR NOT (j ? 'player_id') OR NOT (j ? 'status')
                                   OR NOT (j ? 'handicap') OR NOT (j ? 'tee_id') OR NOT (j ? 'genero')
                                   OR NOT (j ? 'category_id'))) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_esperado mal formado';
  END IF;

  -- ── Locks 1-2: torneo ─────────────────────────────────────────────────────────────────────────────────────
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, t.max_players, COALESCE(t.total_rounds, 1) INTO v_tstatus, v_max_players, v_total_rondas
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego', 'ofrece_retirar', false);
  END IF;
  -- Varias rondas: cada ronda tiene sus tarjetas y el plan (#814) cubre solo torneos de una ronda.
  IF v_total_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas', 'ofrece_retirar', false);
  END IF;

  -- Grupo de origen y tarjetas. Otros escritores de tournament_group_players: el inicio (startTournament enlaza
  -- con el torneo todavía open y lo pone in_progress al final, con un UPDATE que espera este lock), cancelar (solo
  -- draft/open, lo valida la ruta; no cambia el estado antes de borrar, pero nunca corre con el torneo in_progress)
  -- y la gestión de grupos del cliente (authenticated: los triggers grupos_fijos_* la cortan en juego). Ninguno
  -- escribe con el torneo in_progress, que esta RPC exige bajo FOR UPDATE.
  IF (SELECT count(*) FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id) > 1 THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: el inscrito está en más de un grupo';
  END IF;
  SELECT gp.group_id INTO v_origen FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
  IF v_origen IS NOT NULL AND v_origen IS NOT DISTINCT FROM p_grupo_destino THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'mismo-grupo', 'ofrece_retirar', false);
  END IF;
  v_op := CASE WHEN p_borrar_inscrito THEN 'borrar' WHEN v_origen IS NULL THEN 'agregar' ELSE 'mover' END;
  v_grupos := ARRAY(SELECT x FROM unnest(ARRAY[v_origen, p_grupo_destino]) x WHERE x IS NOT NULL);
  IF (SELECT count(*) FROM public.tournament_groups g WHERE g.id = ANY (v_grupos) AND g.tournament_id = p_tournament_id)
     <> cardinality(v_grupos) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: algún grupo no es del torneo';
  END IF;
  SELECT g.ronda_libre_id INTO v_o_card FROM public.tournament_groups g WHERE g.id = v_origen;
  SELECT g.ronda_libre_id INTO v_d_card FROM public.tournament_groups g WHERE g.id = p_grupo_destino;
  IF (v_origen IS NOT NULL AND v_o_card IS NULL) OR (p_grupo_destino IS NOT NULL AND v_d_card IS NULL) THEN
    -- Un grupo creado tras el inicio sin tarjeta (lo resuelve el PR4): no se toca hasta que la tenga.
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-sin-tarjeta', 'ofrece_retirar', false);
  END IF;
  v_cards := ARRAY(SELECT x FROM unnest(ARRAY[v_o_card, v_d_card]) x WHERE x IS NOT NULL);

  -- ── Lock 3: tarjetas en curso ─────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) ORDER BY rl.id FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) AND rl.estado IS DISTINCT FROM 'en_curso') THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-cerrada', 'ofrece_retirar', false);
  END IF;
  -- La política tiene que ser la del torneo que armó estas tarjetas (`formatoDeLaTarjetaDelGrupo`).
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards)
              AND rl.formato_juego IS DISTINCT FROM v_formato AND NOT (v_match AND rl.formato_juego = 'stroke_play')) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_politica no es la del formato de las tarjetas';
  END IF;
  -- Timba y match_pairings: sus filas guardan la ronda; mover o borrar las dejaría apuntando mal. Falla cerrado.
  -- Timba: motivo (el organizador ve por qué). match_pairings: los torneos no los crean, así que es una corrupción.
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) AND rl.reglas_juego IS NOT NULL)
     OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos x WHERE x.ronda_id = ANY (v_cards))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros x WHERE x.ronda_id = ANY (v_cards))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden x WHERE x.ronda_id = ANY (v_cards)) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-con-timba', 'ofrece_retirar', false);
  END IF;
  IF EXISTS (SELECT 1 FROM public.match_pairings x WHERE x.ronda_id = ANY (v_cards)) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: la tarjeta tiene match_pairings';
  END IF;

  -- ── Lock 4: players ───────────────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.players p
   WHERE p.id = p_player_id
      OR p.id IN (SELECT gp.player_id FROM public.tournament_group_players gp WHERE gp.group_id = ANY (v_grupos))
   ORDER BY p.id FOR NO KEY UPDATE;
  SELECT p.status, p.user_id INTO v_status, v_user_id
    FROM public.players p WHERE p.id = p_player_id AND p.tournament_id = p_tournament_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto', 'ofrece_retirar', false);
  END IF;

  -- Su tarjeta individual (`rounds`) FOR UPDATE: un golpe que /api/game guarda en hole_scores toma FOR KEY SHARE
  -- de esa fila (FK), así que espera a esta transacción o esta espera a él y después lo ve (#828).
  PERFORM 1 FROM public.rounds r WHERE r.tournament_id = p_tournament_id AND r.player_id = p_player_id
   ORDER BY r.id FOR UPDATE;

  -- ── Locks 5-6: filas de tarjeta y equipos ─────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = ANY (v_cards) ORDER BY j.id FOR UPDATE;
  PERFORM 1 FROM public.ronda_equipos re WHERE re.ronda_id = ANY (v_cards) ORDER BY re.id FOR UPDATE;

  -- ── Control optimista ─────────────────────────────────────────────────────────────────────────────────────
  IF (p_esperado->'inscrito'->>'status') IS DISTINCT FROM v_status
     OR (p_esperado->'inscrito'->>'grupo')::uuid IS DISTINCT FROM v_origen
     OR jsonb_build_object('handicap', p_esperado->'inscrito'->'handicap', 'tee_id', p_esperado->'inscrito'->'tee_id',
                           'genero', p_esperado->'inscrito'->'genero', 'category_id', p_esperado->'inscrito'->'category_id')
        IS DISTINCT FROM
        (SELECT jsonb_build_object('handicap', COALESCE(to_jsonb(p.handicap_at_registration), 'null'::jsonb),
                                   'tee_id', COALESCE(to_jsonb(p.tee_id), 'null'::jsonb),
                                   'genero', COALESCE(to_jsonb(p.genero), 'null'::jsonb),
                                   'category_id', COALESCE(to_jsonb(p.category_id), 'null'::jsonb))
           FROM public.players p WHERE p.id = p_player_id)
     OR jsonb_array_length(p_esperado->'grupos') <> cardinality(v_grupos)
     OR EXISTS (
          SELECT 1 FROM unnest(v_grupos) gid
           WHERE NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(p_esperado->'grupos') eg
              WHERE (eg->>'group_id')::uuid = gid
                AND (eg->>'ronda_libre_id')::uuid IS NOT DISTINCT FROM (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.id = gid)
                AND COALESCE((SELECT jsonb_agg(jsonb_build_object('player_id', (j->>'player_id')::uuid, 'status', j->'status', 'handicap', j->'handicap',
                                                                  'tee_id', j->'tee_id', 'genero', j->'genero', 'category_id', j->'category_id')
                                               ORDER BY (j->>'player_id')::uuid)
                                FROM jsonb_array_elements(eg->'jugadores') j), '[]'::jsonb)
                    = COALESCE((SELECT jsonb_agg(jsonb_build_object('player_id', p.id, 'status', to_jsonb(p.status),
                                                                    'handicap', COALESCE(to_jsonb(p.handicap_at_registration), 'null'::jsonb),
                                                                    'tee_id', COALESCE(to_jsonb(p.tee_id), 'null'::jsonb),
                                                                    'genero', COALESCE(to_jsonb(p.genero), 'null'::jsonb),
                                                                    'category_id', COALESCE(to_jsonb(p.category_id), 'null'::jsonb))
                                                 ORDER BY p.id)
                                  FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
                                 WHERE gp.group_id = gid), '[]'::jsonb))) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto', 'ofrece_retirar', false);
  END IF;

  -- Cada fila de las tarjetas tocadas es de exactamente un inscrito de su grupo (si no, los conteos mienten).
  IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
              JOIN public.tournament_groups g ON g.ronda_libre_id = j.ronda_id
             WHERE j.ronda_id = ANY (v_cards)
               AND (SELECT count(*) FROM public.tournament_group_players gp
                     WHERE gp.jugador_ronda_id = j.id AND gp.group_id = g.id) <> 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tocada tiene filas sin inscrito de su grupo';
  END IF;
  IF v_compartida AND EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = ANY (v_cards)
                               GROUP BY re.ronda_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tiene más de un equipo';
  END IF;

  -- ── Estado, bajo lock ─────────────────────────────────────────────────────────────────────────────────────
  -- `estadoDelInscrito`.
  v_estado := CASE WHEN v_status = ANY (c_fuera) THEN 'retirado'
                   WHEN v_status = 'approved' THEN 'compite' ELSE 'sin-aprobar' END;
  SELECT gp.jugador_ronda_id INTO v_jrid FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
  IF v_jrid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid AND j.ronda_id = v_o_card) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: la fila del inscrito no es de la tarjeta de su grupo';
  END IF;
  IF v_estado = 'sin-aprobar' AND v_jrid IS NOT NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un inscrito sin aprobar tiene fila de tarjeta';
  END IF;
  -- Un WD/DQ puede no tener fila (se retiró antes del inicio y no se materializó); uno que compite, no.
  IF v_estado = 'compite' AND v_origen IS NOT NULL AND v_jrid IS NULL THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: inscrito que compite en un grupo con tarjeta sin fila enlazada';
  END IF;

  -- InscritoAColocar.tieneGolpes: su fila del grupo y, sin grupo, su tarjeta individual del torneo (#828). Al
  -- borrar se mira la individual SIEMPRE (falla cerrado: borrar `players` arrastra sus rounds y hole_scores).
  -- Cualquier fila de hole_scores cuenta como anotación.
  v_ins_golpes := COALESCE((SELECT public.tarjeta_tiene_anotaciones(j.scores) FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid), false)
    OR ((v_origen IS NULL OR v_op = 'borrar') AND EXISTS (
          SELECT 1 FROM public.hole_scores hs JOIN public.rounds r ON r.id = hs.round_id
           WHERE r.tournament_id = p_tournament_id AND r.player_id = p_player_id));

  -- GrupoEnJuego de origen y destino: miembros = aprobados del grupo; filas = de su tarjeta; golpes = los del
  -- equipo en bola compartida, los de cualquier fila (también WD/DQ) en el resto.
  IF v_origen IS NOT NULL THEN
    SELECT count(*) INTO v_o_miembros FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
     WHERE gp.group_id = v_origen AND p.status = 'approved';
    SELECT count(*) INTO v_o_filas FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card;
    v_o_golpes := CASE WHEN v_compartida
      THEN EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_o_card AND public.tarjeta_tiene_anotaciones(re.scores))
      ELSE EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card AND public.tarjeta_tiene_anotaciones(j.scores)) END;
  END IF;
  IF p_grupo_destino IS NOT NULL THEN
    SELECT count(*) INTO v_d_miembros FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
     WHERE gp.group_id = p_grupo_destino AND p.status = 'approved';
    SELECT count(*) INTO v_d_filas FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card;
    v_d_golpes := CASE WHEN v_compartida
      THEN EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_d_card AND public.tarjeta_tiene_anotaciones(re.scores))
      ELSE EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card AND public.tarjeta_tiene_anotaciones(j.scores)) END;
  END IF;

  -- ── Motivos: espejo de `motivoParaNoColocar`, en el mismo orden ───────────────────────────────────────────
  -- D11.
  IF v_op <> 'borrar' AND v_estado = 'retirado' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'retirado-no-se-mueve', 'ofrece_retirar', false);
  END IF;
  -- #828: sus golpes viven en su tarjeta individual.
  IF v_op = 'agregar' AND v_ins_golpes THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'agregar-con-tarjeta-individual', 'ofrece_retirar', false);
  END IF;
  IF v_op = 'borrar' AND v_estado = 'sin-aprobar' THEN
    IF v_ins_golpes THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-con-golpes', 'ofrece_retirar', false);
    END IF;
  ELSIF v_op = 'borrar' THEN
    -- D1 (en bola compartida los golpes son del equipo) y D8.
    IF v_ins_golpes OR (v_compartida AND v_o_golpes) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-con-golpes', 'ofrece_retirar', v_estado = 'compite');
    END IF;
    IF v_match AND v_o_golpes THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'borrar-match-en-juego', 'ofrece_retirar', v_estado = 'compite');
    END IF;
  END IF;

  IF NOT (v_op = 'borrar' AND v_estado = 'sin-aprobar') THEN
    IF v_match AND p_grupo_destino IS NOT NULL THEN
      IF v_d_filas + 1 > v_jpm THEN  -- D10
        RETURN jsonb_build_object('ok', false, 'motivo', 'match-play-grupo-lleno', 'ofrece_retirar', false);
      END IF;
      IF v_o_golpes OR v_d_golpes THEN  -- D6
        RETURN jsonb_build_object('ok', false, 'motivo', 'match-play-con-golpes', 'ofrece_retirar', false);
      END IF;
    END IF;
    -- D2.
    IF v_equipo AND NOT v_compartida AND v_op = 'mover' AND (v_o_golpes OR v_d_golpes) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'mejor-bola-con-golpes', 'ofrece_retirar', false);
    END IF;

    IF v_equipo THEN
      v_sale_m := CASE WHEN v_estado = 'compite' THEN 1 ELSE 0 END;
      v_sale_f := CASE WHEN v_jrid IS NULL THEN 0 ELSE 1 END;  -- sin aprobar, o WD/DQ sin fila
      IF p_grupo_destino IS NOT NULL THEN
        v_quedan := v_d_miembros + 1;
        IF public.equipo_excede_su_tope(p_grupo_destino, 1, v_max) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-lleno', 'ofrece_retirar', false);
        END IF;
        -- `equipoAlPie` por conteos y, en mejor bola, `estadoDelEquipoMejorBola` sobre la tarjeta real: un hoyo con
        -- golpes (> 0, `hoyoConGolpes`) de un DQ que ningún compañero no-DQ cubre deja al bando DQ.
        IF v_d_golpes AND (
             (v_pie_ret AND v_d_filas > v_d_miembros)
             OR (NOT v_compartida AND v_d_miembros = 0 AND v_d_filas > 0)
             OR (NOT v_compartida AND EXISTS (
                   SELECT 1
                     FROM public.ronda_libre_jugadores dq
                     JOIN public.tournament_group_players gq ON gq.jugador_ronda_id = dq.id
                     JOIN public.players pq ON pq.id = gq.player_id AND pq.status = 'disqualified'
                     CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(dq.scores) = 'object' THEN dq.scores ELSE '{}'::jsonb END) h
                    WHERE dq.ronda_id = v_d_card
                      AND jsonb_typeof(h.value) = 'number' AND (h.value)::numeric > 0
                      AND NOT EXISTS (
                        SELECT 1 FROM public.ronda_libre_jugadores ok
                          JOIN public.tournament_group_players gk ON gk.jugador_ronda_id = ok.id
                          JOIN public.players pk ON pk.id = gk.player_id AND pk.status IS DISTINCT FROM 'disqualified'
                         WHERE ok.ronda_id = v_d_card AND jsonb_typeof(ok.scores) = 'object'
                           AND jsonb_typeof(ok.scores->h.key) = 'number' AND (ok.scores->>h.key)::numeric > 0)))) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-al-pie', 'ofrece_retirar', false);
        END IF;
        IF v_compartida AND v_d_golpes AND v_quedan < v_min THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-incompleto', 'ofrece_retirar', false);
        END IF;
      END IF;
      IF v_origen IS NOT NULL THEN
        v_quedan := v_o_miembros - v_sale_m;
        v_filas_q := v_o_filas - v_sale_f;
        IF v_o_golpes AND v_sale_f > 0 AND v_filas_q <= 0 THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-sin-miembros', 'ofrece_retirar', false);
        END IF;
        IF v_o_golpes AND v_sale_m > 0 AND v_quedan < (CASE WHEN v_compartida THEN v_min ELSE 1 END) THEN
          RETURN jsonb_build_object('ok', false, 'motivo', 'equipo-con-golpes-incompleto', 'ofrece_retirar', false);
        END IF;
      END IF;
    END IF;
  END IF;

  -- D12: colocar a un sin aprobar lo aprueba. Ocupa cupo como un alta (`enroll_player`, "bloquear + ampliar"):
  -- sobre el cupo no entra; el organizador amplía max_players. Falla cerrado.
  IF v_op <> 'borrar' AND v_estado = 'sin-aprobar' THEN
    IF public.cupo_del_torneo_excedido(p_tournament_id, 1) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'cupo-lleno', 'ofrece_retirar', false);
    END IF;
  END IF;

  -- ── Escrituras ────────────────────────────────────────────────────────────────────────────────────────────
  IF v_op = 'borrar' THEN
    IF p_fila IS NOT NULL THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: borrar no lleva p_fila';
    END IF;
    DELETE FROM public.tournament_group_players gp WHERE gp.player_id = p_player_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> (CASE WHEN v_origen IS NULL THEN 0 ELSE 1 END) THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: tournament_group_players borró % filas', v_n;
    END IF;
    IF v_jrid IS NOT NULL THEN
      DELETE FROM public.ronda_libre_jugadores j WHERE j.id = v_jrid AND j.ronda_id = v_o_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: la fila de tarjeta borró % filas', v_n;
      END IF;
    END IF;
    DELETE FROM public.players p WHERE p.id = p_player_id AND p.tournament_id = p_tournament_id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: players borró % filas', v_n;
    END IF;
  ELSE
    -- D12.
    IF v_estado = 'sin-aprobar' THEN
      UPDATE public.players p SET status = 'approved', status_changed_at = now()
       WHERE p.id = p_player_id AND p.status = v_status;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: la aprobación actualizó % filas', v_n;
      END IF;
      v_aprobado := true;
    END IF;

    -- D13 (solo foursome, `al_pie_con_retirado`, como dice el plan): una pareja SIN golpes que se completa suelta
    -- TODAS sus filas WD/DQ (salen del grupo y de la tarjeta; la inscripción queda, retirada y sin grupo). Si
    -- quedara alguna, `estadoDelEquipoFoursome` mandaría la pareja al pie. En scramble y mejor bola el WD/DQ
    -- conserva su fila (comportamiento de hoy; cambiarlo es decisión de producto).
    IF v_pie_ret AND NOT v_d_golpes AND v_d_miembros + 1 >= v_min THEN
      SELECT COALESCE(array_agg(gp.id), '{}'), COALESCE(array_agg(gp.jugador_ronda_id) FILTER (WHERE gp.jugador_ronda_id IS NOT NULL), '{}')
        INTO v_ret_gp, v_ret_jr
        FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = p_grupo_destino AND p.status = ANY (c_fuera);
      v_retirados := cardinality(v_ret_gp);
      -- Sin golpes en el equipo, ninguna fila WD/DQ puede tener anotaciones; si las tiene, algo no calza: aborta.
      IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                  WHERE j.id = ANY (v_ret_jr) AND public.tarjeta_tiene_anotaciones(j.scores)) THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 iba a borrar una fila WD/DQ con anotaciones';
      END IF;
      IF v_retirados > 0 THEN
        DELETE FROM public.tournament_group_players gp WHERE gp.id = ANY (v_ret_gp);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> v_retirados THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 sacó % de % retirados del grupo', v_n, v_retirados;
        END IF;
        DELETE FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card AND j.id = ANY (v_ret_jr);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> cardinality(v_ret_jr) THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: D13 borró % de % filas de retirados', v_n, cardinality(v_ret_jr);
        END IF;
      END IF;
    END IF;

    -- La fila del inscrito: la suya viaja (mover); si no tiene, se crea (agregar, o D12).
    IF v_jrid IS NOT NULL THEN
      IF p_fila IS NOT NULL THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_fila para un inscrito que ya tiene fila';
      END IF;
      UPDATE public.ronda_libre_jugadores j SET ronda_id = v_d_card WHERE j.id = v_jrid AND j.ronda_id = v_o_card;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: mover la fila actualizó % filas', v_n;
      END IF;
    ELSE
      IF p_fila IS NULL THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: falta p_fila para crear la fila del inscrito';
      END IF;
      -- LB-24: la fila nace con el tee resuelto del inscrito (p_fila.tees; null = hereda el de la ronda, como antes).
      INSERT INTO public.ronda_libre_jugadores (ronda_id, nombre, user_id, handicap, handicap_de_inscripcion, scores, tees)
      VALUES (v_d_card, btrim(p_fila->>'nombre'), v_user_id, (p_fila->>'handicap')::numeric,
              COALESCE((p_fila->>'handicap_de_inscripcion')::boolean, false), '{}'::jsonb, NULLIF(btrim(p_fila->>'tees'), ''))
      RETURNING id INTO v_jrid;
    END IF;

    IF v_origen IS NOT NULL THEN
      UPDATE public.tournament_group_players gp SET group_id = p_grupo_destino, jugador_ronda_id = v_jrid
       WHERE gp.player_id = p_player_id AND gp.group_id = v_origen;
    ELSE
      INSERT INTO public.tournament_group_players (group_id, player_id, jugador_ronda_id)
      VALUES (p_grupo_destino, p_player_id, v_jrid);
    END IF;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: tournament_group_players escribió % filas', v_n;
    END IF;

    -- Equipo destino: el grupo es el equipo (`materializeGroupScorecard`); si la tarjeta no lo tenía, se crea.
    IF v_equipo THEN
      SELECT re.id INTO v_equipo_id FROM public.ronda_equipos re WHERE re.ronda_id = v_d_card;
      IF v_equipo_id IS NULL THEN
        INSERT INTO public.ronda_equipos (ronda_id, nombre, scores)
        SELECT v_d_card, g.name, '{}'::jsonb FROM public.tournament_groups g WHERE g.id = p_grupo_destino
        RETURNING id INTO v_equipo_id;
        v_eq_creado := true;
      END IF;
      DELETE FROM public.ronda_equipo_jugadores rej WHERE rej.jugador_id = v_jrid;
      INSERT INTO public.ronda_equipo_jugadores (equipo_id, jugador_id, orden)
      SELECT v_equipo_id, v_jrid, COALESCE(max(rej.orden) + 1, 0)
        FROM public.ronda_equipo_jugadores rej WHERE rej.equipo_id = v_equipo_id;
    END IF;

    -- D12: su tarjeta individual (`rounds`), como cualquier aprobado (`ensureRound1Cards`).
    IF v_aprobado THEN
      v_r := public.asegurar_tarjeta_vigente(p_tournament_id, p_player_id);
      IF (v_r->>'ok')::boolean IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: asegurar_tarjeta_vigente: %', v_r;
      END IF;
    END IF;
  END IF;

  -- Equipo de origen sin filas: si no tiene golpes se borra; con golpes no puede pasar (motivo de arriba).
  IF v_equipo AND v_o_card IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_o_card) THEN
    IF v_o_golpes THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: un equipo con golpes quedaría sin miembros';
    END IF;
    DELETE FROM public.ronda_equipos re WHERE re.ronda_id = v_o_card;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_eq_borrado := v_n > 0;
  END IF;

  -- Hándicap de los equipos que quedan con filas: exactamente los grupos tocados con filas.
  IF v_equipo THEN
    IF (SELECT count(*) FROM jsonb_array_elements(v_equipos)) <>
       (SELECT count(*) FROM unnest(v_grupos) gid
         WHERE EXISTS (SELECT 1 FROM public.tournament_groups g JOIN public.ronda_libre_jugadores j ON j.ronda_id = g.ronda_libre_id
                        WHERE g.id = gid))
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_equipos) e
                   WHERE NOT ((e->>'group_id')::uuid = ANY (v_grupos))) THEN
      RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos no trae exactamente los equipos tocados con filas';
    END IF;
    FOR v_e IN SELECT e FROM jsonb_array_elements(v_equipos) e LOOP
      -- Bola compartida: con >= min que compiten el hándicap es obligatorio. Mejor bola: siempre null.
      SELECT count(*) INTO v_n FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = (v_e->>'group_id')::uuid AND p.status = 'approved';
      IF (v_compartida AND v_n >= v_min AND (jsonb_typeof(v_e->'handicap_equipo') = 'null' OR jsonb_typeof(v_e->'handicap_equipo_juego') = 'null'))
         OR (NOT v_compartida AND (jsonb_typeof(v_e->'handicap_equipo') <> 'null' OR jsonb_typeof(v_e->'handicap_equipo_juego') <> 'null')) THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: hándicap de equipo inválido para el grupo %', v_e->>'group_id';
      END IF;
      UPDATE public.ronda_equipos re
         SET handicap_equipo = (v_e->>'handicap_equipo')::numeric,
             handicap_equipo_juego = (v_e->>'handicap_equipo_juego')::smallint
       WHERE re.ronda_id = (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.id = (v_e->>'group_id')::uuid);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'colocar_inscrito_en_grupo: el equipo del grupo % actualizó % filas', v_e->>'group_id', v_n;
      END IF;
    END LOOP;
  ELSIF jsonb_array_length(v_equipos) > 0 THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: p_equipos fuera de un formato por equipos';
  END IF;

  -- Formato de las tarjetas (match play: un par anota match, otro tamaño stroke play; espejo de
  -- `formatoDeLaTarjetaDelGrupo`). Lo decide la RPC con el conteo final de filas. Una tarjeta sin filas queda como
  -- está (nadie anota; al llegar alguien se recalcula). Una con anotaciones nunca cambia (D6/D8 lo impiden antes).
  IF v_match THEN
    FOREACH v_card IN ARRAY v_cards LOOP
      SELECT count(*) INTO v_n FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card;
      CONTINUE WHEN v_n = 0;
      v_fmt := CASE WHEN v_n = v_jpm THEN v_formato ELSE 'stroke_play' END;
      IF (SELECT rl.formato_juego FROM public.rondas_libres rl WHERE rl.id = v_card) IS DISTINCT FROM v_fmt THEN
        IF EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card AND public.tarjeta_tiene_anotaciones(j.scores)) THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: no se cambia el formato de una tarjeta con anotaciones';
        END IF;
        UPDATE public.rondas_libres rl SET formato_juego = v_fmt WHERE rl.id = v_card;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n <> 1 THEN
          RAISE EXCEPTION 'colocar_inscrito_en_grupo: no se pudo fijar el formato de la tarjeta %', v_card;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- ── Invariantes de cada grupo tocado (aborta si alguna falla) ─────────────────────────────────────────────
  -- integrantes >= miembros; cada aprobado del grupo enlazado a una fila de SU tarjeta; ninguna fila suelta.
  IF EXISTS (SELECT 1 FROM public.tournament_group_players gp
               JOIN public.tournament_groups g ON g.id = gp.group_id
               JOIN public.players p ON p.id = gp.player_id
              WHERE gp.group_id = ANY (v_grupos)
                AND (p.status = 'approved' OR gp.jugador_ronda_id IS NOT NULL)
                AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                                 WHERE j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id))
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                 JOIN public.tournament_groups g ON g.ronda_libre_id = j.ronda_id
                WHERE j.ronda_id = ANY (v_cards)
                  AND (SELECT count(*) FROM public.tournament_group_players gp
                        WHERE gp.jugador_ronda_id = j.id AND gp.group_id = g.id) <> 1) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: quedó un inscrito o una fila sin enlazar';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_grupos) gid
              JOIN public.tournament_groups g ON g.id = gid
             WHERE (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = g.ronda_libre_id)
                 < (SELECT count(*) FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
                     WHERE gp.group_id = gid AND p.status = 'approved')) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un grupo quedó con menos filas que jugadores que compiten';
  END IF;
  IF v_equipo AND EXISTS (
       SELECT 1 FROM unnest(v_cards) c
        WHERE (SELECT count(*) FROM public.ronda_equipos re WHERE re.ronda_id = c)
              <> CASE WHEN EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = c) THEN 1 ELSE 0 END
           OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = c
                       AND (SELECT count(*) FROM public.ronda_equipo_jugadores rej
                              JOIN public.ronda_equipos re ON re.id = rej.equipo_id AND re.ronda_id = c
                             WHERE rej.jugador_id = j.id) <> 1)
           OR EXISTS (SELECT 1 FROM public.ronda_equipo_jugadores rej
                        JOIN public.ronda_equipos re ON re.id = rej.equipo_id AND re.ronda_id = c
                        JOIN public.ronda_libre_jugadores j ON j.id = rej.jugador_id
                       WHERE j.ronda_id IS DISTINCT FROM c)) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un equipo quedó con miembros que no son las filas de su tarjeta';
  END IF;
  IF v_match AND v_d_card IS NOT NULL
     AND (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_d_card) > v_jpm THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: un grupo de match play quedó con más de % jugadores', v_jpm;
  END IF;
  -- Cada tarjeta tocada con filas anota en el formato que le toca: el del torneo, o stroke play si es match play y
  -- no es un par.
  IF EXISTS (SELECT 1 FROM public.rondas_libres rl
              WHERE rl.id = ANY (v_cards)
                AND EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = rl.id)
                AND rl.formato_juego IS DISTINCT FROM
                    CASE WHEN v_match AND (SELECT count(*) FROM public.ronda_libre_jugadores j WHERE j.ronda_id = rl.id) <> v_jpm
                         THEN 'stroke_play' ELSE v_formato END) THEN
    RAISE EXCEPTION 'colocar_inscrito_en_grupo: una tarjeta tocada quedó con un formato que no es el suyo';
  END IF;

  RETURN jsonb_build_object('ok', true, 'operacion', v_op, 'jugador_ronda_id', CASE WHEN v_op = 'borrar' THEN NULL ELSE v_jrid END,
                            'aprobado', v_aprobado, 'retirados_quitados', v_retirados,
                            'equipo_creado', v_eq_creado, 'equipo_borrado', v_eq_borrado);
END;
$function$;
CREATE OR REPLACE FUNCTION public.completar_enlace_del_cruce(p_group_id uuid, p_ronda_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t      uuid;
  v_ronda  uuid;
  v_sin    integer;
  v_n      integer;
  v_gp     record;
  v_fila   uuid;
BEGIN
  SELECT tournament_id INTO v_t FROM public.tournament_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'completar_enlace_del_cruce: el grupo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = p_group_id) THEN
    RAISE EXCEPTION 'completar_enlace_del_cruce: el grupo no es de un cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT ronda_libre_id INTO v_ronda FROM public.tournament_groups WHERE id = p_group_id FOR UPDATE;
  PERFORM 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id ORDER BY gp.player_id FOR UPDATE;
  IF v_ronda IS DISTINCT FROM p_ronda_id THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'resuelto');
  END IF;
  PERFORM 1 FROM public.rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;

  SELECT count(*) INTO v_n FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id;
  IF v_n <> 2 THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'jugadores');
  END IF;
  SELECT count(*) INTO v_n FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id;
  IF v_n <> 2 OR EXISTS (
       SELECT 1 FROM public.tournament_group_players gp
        WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.id = gp.jugador_ronda_id AND j.ronda_id = p_ronda_id)) THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'no-calza');
  END IF;
  SELECT count(*) INTO v_sin FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL;
  IF v_sin = 0 THEN
    RETURN jsonb_build_object('completado', true, 'motivo', null);
  END IF;

  -- Todo o nada: si un jugador no tiene su fila sin ambigüedad, se deshacen los enlaces que esta llamada ya puso.
  BEGIN
    FOR v_gp IN
      SELECT gp.id, p.user_id FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
       WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL ORDER BY gp.player_id
    LOOP
      SELECT count(*), min(j.id::text)::uuid INTO v_n, v_fila
        FROM public.ronda_libre_jugadores j
       WHERE j.ronda_id = p_ronda_id
         AND NOT EXISTS (SELECT 1 FROM public.tournament_group_players o WHERE o.group_id = p_group_id AND o.jugador_ronda_id = j.id)
         AND ((v_gp.user_id IS NOT NULL AND j.user_id = v_gp.user_id) OR (j.user_id IS NULL AND v_sin = 1));
      IF v_n <> 1 THEN
        RAISE EXCEPTION 'ambiguo' USING ERRCODE = 'P0004';
      END IF;
      UPDATE public.tournament_group_players SET jugador_ronda_id = v_fila WHERE id = v_gp.id;
    END LOOP;
  EXCEPTION WHEN SQLSTATE 'P0004' THEN
    RETURN jsonb_build_object('completado', false, 'motivo', 'ambiguo');
  END;
  RETURN jsonb_build_object('completado', true, 'motivo', null);
END;
$function$;
CREATE OR REPLACE FUNCTION public.copa_valores_bloqueados(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.tournament_groups g
     WHERE g.tournament_id = p_tournament_id
       AND g.ronda_libre_id IS NOT NULL
       AND public.ronda_libre_tiene_golpes(g.ronda_libre_id)
  );
$function$;
CREATE OR REPLACE FUNCTION public.copa_valores_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Exención deliberada de service_role y postgres (migración 20261205100000): corrección por migración o comité.
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF (NEW.valor_en_copa IS DISTINCT FROM 1 OR NEW.es_capitanes IS TRUE)
       AND COALESCE(public.copa_valores_bloqueados(NEW.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
  ELSE
    IF (NEW.valor_en_copa IS DISTINCT FROM OLD.valor_en_copa OR NEW.es_capitanes IS DISTINCT FROM OLD.es_capitanes)
       AND COALESCE(public.copa_valores_bloqueados(OLD.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
    -- Mover un match con valor o marca a una copa ya empezada equivale a insertarlo ahí: mismo rechazo que el INSERT.
    IF NEW.tournament_id IS DISTINCT FROM OLD.tournament_id
       AND (NEW.valor_en_copa IS DISTINCT FROM 1 OR NEW.es_capitanes IS TRUE)
       AND COALESCE(public.copa_valores_bloqueados(NEW.tournament_id), false) THEN
      RAISE EXCEPTION 'La copa ya empezó: el valor de los matches queda fijo'
        USING ERRCODE = 'P0001', HINT = 'copa_valores_bloqueados';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.course_name_canonical_ordered(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT array_to_string(course_name_tokens(p_name), ' ')
$function$;
CREATE OR REPLACE FUNCTION public.course_name_canonical(p_name text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT array_to_string(
    ARRAY(SELECT unnest(course_name_tokens(p_name)) ORDER BY 1), ' '
  )
$function$;
CREATE OR REPLACE FUNCTION public.course_name_tokens(p_name text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  SELECT COALESCE(array_agg(tok ORDER BY ord), ARRAY[]::text[])
  FROM (
    SELECT tok, ord
    FROM unnest(
      string_to_array(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              lower(unaccent_immutable(coalesce(p_name, ''))),
              '\y(varones|damas|caballeros)\y', ' ', 'g'  -- quitar género
            ),
            '[^a-z0-9]+', ' ', 'g'                        -- puntuación → espacio
          ),
          '\s+', ' ', 'g'
        ),
        ' '
      )
    ) WITH ORDINALITY AS u(tok, ord)
    WHERE length(tok) > 1
      AND tok NOT IN (
        'club','de','golf','las','los','la','el','del','y',
        'country','campo','and','the','links','course','cg',
        '18','9','hole','holes','hoyos'
      )
  ) t
$function$;
CREATE OR REPLACE FUNCTION public.crear_grupo_del_cruce(p_match_id uuid, p_nombre text, p_sort_order integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t    uuid;
  v_m    public.tournament_bracket_matches%ROWTYPE;
  v_modo text;
  v_id   uuid;
BEGIN
  IF p_nombre IS NULL OR btrim(p_nombre) = '' OR p_sort_order IS NULL THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: falta el nombre o el orden del grupo' USING ERRCODE = '22023';
  END IF;

  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.group_id IS NOT NULL THEN
    RETURN jsonb_build_object('group_id', v_m.group_id, 'creado', false);
  END IF;
  IF v_m.player_a_id IS NULL OR v_m.player_b_id IS NULL OR v_m.ganador_player_id IS NOT NULL THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el cruce no está listo para jugarse' USING ERRCODE = 'P0003';
  END IF;

  SELECT t.bracket_mode INTO v_modo FROM public.tournaments t WHERE t.id = v_t;
  IF v_modo IS DISTINCT FROM 'single_elimination' THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el torneo no se juega con llave' USING ERRCODE = 'P0003';
  END IF;
  IF NOT public.torneo_con_grupos_fijos(v_t) THEN
    RAISE EXCEPTION 'crear_grupo_del_cruce: el torneo no ha empezado' USING ERRCODE = 'P0003';
  END IF;

  INSERT INTO public.tournament_groups (tournament_id, name, sort_order)
  VALUES (v_t, btrim(p_nombre), p_sort_order)
  RETURNING id INTO v_id;
  INSERT INTO public.tournament_group_players (group_id, player_id)
  VALUES (v_id, v_m.player_a_id), (v_id, v_m.player_b_id);
  UPDATE public.tournament_bracket_matches SET group_id = v_id WHERE id = p_match_id;

  RETURN jsonb_build_object('group_id', v_id, 'creado', true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.crear_grupo_en_juego(p_tournament_id uuid, p_group_id uuid, p_nombre text, p_tarjeta jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_tstatus  text;
  v_rondas   integer;
  v_creador  uuid;
  v_anotador uuid;   -- el del grupo que ya existe; un grupo nuevo nace sin anotador
  v_card     uuid;
  v_grupo    uuid;
  v_nombre   text;
  v_previa   uuid;
  v_n        integer;
  -- Puntos propios: null de SQL = la tabla oficial (la columna no guarda un null de JSON).
  v_puntos   jsonb := NULLIF(p_tarjeta->'stableford_points', 'null'::jsonb);
BEGIN
  -- ── Forma de los parámetros ───────────────────────────────────────────────────────────────────────────────
  IF p_tournament_id IS NULL THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: p_tournament_id es obligatorio';
  END IF;
  IF (p_group_id IS NULL) = (p_nombre IS NULL) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: grupo nuevo lleva nombre; un grupo existente, no';
  END IF;
  IF p_nombre IS NOT NULL AND (btrim(p_nombre) = '' OR char_length(btrim(p_nombre)) > 60) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: nombre vacío o de más de 60 caracteres';
  END IF;
  IF jsonb_typeof(p_tarjeta) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_tarjeta) k
                 WHERE k NOT IN ('codigo', 'course_id', 'course_name', 'tees', 'holes', 'hoyo_inicio',
                                 'fecha', 'formato_juego', 'modo_juego', 'hcp_pct', 'stableford_points'))
     OR jsonb_typeof(p_tarjeta->'codigo') IS DISTINCT FROM 'string' OR btrim(p_tarjeta->>'codigo') = ''
     OR jsonb_typeof(p_tarjeta->'course_id') NOT IN ('string', 'null') OR NOT (p_tarjeta ? 'course_id')
     OR jsonb_typeof(p_tarjeta->'course_name') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'tees') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'holes') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_tarjeta->'hoyo_inicio') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_tarjeta->'fecha') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'formato_juego') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'modo_juego') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_tarjeta->'hcp_pct') IS DISTINCT FROM 'number'
     OR COALESCE(jsonb_typeof(p_tarjeta->'stableford_points'), 'null') NOT IN ('object', 'null') THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: p_tarjeta mal formada';
  END IF;

  -- ── Locks 0-2: llave y torneo ─────────────────────────────────────────────────────────────────────────────
  PERFORM public.bloquear_llave(p_tournament_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status, COALESCE(t.total_rounds, 1), t.organizer_id INTO v_tstatus, v_rondas, v_creador
    FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: el torneo % no existe', p_tournament_id;
  END IF;
  IF v_tstatus IS DISTINCT FROM 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-no-en-juego');
  END IF;
  IF v_rondas > 1 THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-varias-rondas');
  END IF;
  -- Con llave armada, los grupos son sus cruces: los crea ella.
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_tournament_id) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'grupos-de-la-llave');
  END IF;

  -- Sin ninguna tarjeta de grupo el torneo se anota por jugador en `hole_scores` (la misma regla que
  -- `juegaConTarjetasDeGrupo`, src/golf/torneo/tarjeta-del-grupo.ts). La primera lo pasaría al otro camino con gente
  -- anotando. No se mira si ya hay golpes: uno puede venir en vuelo, y este camino no toma locks de `rounds`.
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'torneo-sin-tarjetas');
  END IF;

  -- ── El grupo ──────────────────────────────────────────────────────────────────────────────────────────────
  IF p_group_id IS NOT NULL THEN
    SELECT g.name, g.ronda_libre_id, g.anotador_user_id INTO v_nombre, v_previa, v_anotador
      FROM public.tournament_groups g WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-no-existe');
    END IF;
    IF v_previa IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-tarjeta');
    END IF;
    -- Uno con inscritos (p. ej. solo pendientes, que el inicio no materializa) no se arma acá: sus inscritos
    -- tendrían que entrar por `colocar_inscrito_en_grupo`, con sus reglas. Falla cerrado.
    IF EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'grupo-con-jugadores');
    END IF;
  ELSE
    v_nombre := btrim(p_nombre);
    IF EXISTS (SELECT 1 FROM public.tournament_groups g
                WHERE g.tournament_id = p_tournament_id AND lower(btrim(g.name)) = lower(v_nombre)) THEN
      RETURN jsonb_build_object('ok', false, 'motivo', 'nombre-repetido');
    END IF;
  END IF;

  -- La tarjeta juega lo mismo que las del inicio (`tarjetaDeGrupoDeTorneo`): calza con alguna. Si no, algo
  -- cambió en el torneo desde el inicio y no se adivina cuál vale.
  IF NOT EXISTS (
       SELECT 1 FROM public.tournament_groups g JOIN public.rondas_libres rl ON rl.id = g.ronda_libre_id
        WHERE g.tournament_id = p_tournament_id
          AND rl.course_id IS NOT DISTINCT FROM (p_tarjeta->>'course_id')::uuid
          AND rl.holes IS NOT DISTINCT FROM (p_tarjeta->>'holes')::integer
          AND rl.hoyo_inicio IS NOT DISTINCT FROM (p_tarjeta->>'hoyo_inicio')::smallint
          AND rl.tees IS NOT DISTINCT FROM p_tarjeta->>'tees'
          AND rl.fecha IS NOT DISTINCT FROM (p_tarjeta->>'fecha')::date
          AND rl.modo_juego IS NOT DISTINCT FROM p_tarjeta->>'modo_juego'
          AND rl.hcp_pct IS NOT DISTINCT FROM (p_tarjeta->>'hcp_pct')::smallint
          AND rl.stableford_points IS NOT DISTINCT FROM v_puntos
          AND (rl.formato_juego = p_tarjeta->>'formato_juego'
               OR (rl.formato_juego = 'match_play' AND p_tarjeta->>'formato_juego' = 'stroke_play'))) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'tarjeta-distinta');
  END IF;

  -- ── Escrituras ────────────────────────────────────────────────────────────────────────────────────────────
  BEGIN
    INSERT INTO public.rondas_libres (codigo, creador_id, course_id, course_name, tees, holes, hoyo_inicio,
                                      fecha, estado, formato_juego, modo_juego, hcp_pct, stableford_points,
                                      admin_mode, admin_user_id)
    VALUES (btrim(p_tarjeta->>'codigo'), v_creador, (p_tarjeta->>'course_id')::uuid,
            p_tarjeta->>'course_name', p_tarjeta->>'tees', (p_tarjeta->>'holes')::integer,
            (p_tarjeta->>'hoyo_inicio')::smallint, (p_tarjeta->>'fecha')::date, 'en_curso', p_tarjeta->>'formato_juego',
            p_tarjeta->>'modo_juego', (p_tarjeta->>'hcp_pct')::smallint, v_puntos,
            v_anotador IS NOT NULL, v_anotador)
    RETURNING id INTO v_card;
  EXCEPTION WHEN unique_violation THEN
    -- rondas_libres_codigo_key: el código aleatorio ya existe. Nada quedó escrito; la app pide otro.
    RETURN jsonb_build_object('ok', false, 'motivo', 'codigo-repetido');
  END;

  IF p_group_id IS NULL THEN
    INSERT INTO public.tournament_groups (tournament_id, name, sort_order, ronda_libre_id)
    SELECT p_tournament_id, v_nombre, COALESCE(max(g.sort_order) + 1, 0), v_card
      FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id
    RETURNING id INTO v_grupo;
  ELSE
    UPDATE public.tournament_groups g SET ronda_libre_id = v_card
     WHERE g.id = p_group_id AND g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'crear_grupo_en_juego: enlazar la tarjeta actualizó % grupos', v_n;
    END IF;
    v_grupo := p_group_id;
  END IF;

  -- ── Invariantes: un grupo sin inscritos, enlazado a una tarjeta en curso, vacía y sin equipo ───────────────
  IF (SELECT count(*) FROM public.tournament_groups g WHERE g.ronda_libre_id = v_card) <> 1
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.id = v_grupo AND g.ronda_libre_id = v_card)
     OR EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = v_grupo)
     OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = v_card)
     OR EXISTS (SELECT 1 FROM public.ronda_equipos re WHERE re.ronda_id = v_card) THEN
    RAISE EXCEPTION 'crear_grupo_en_juego: el grupo nuevo no quedó vacío y enlazado a su tarjeta';
  END IF;

  RETURN jsonb_build_object('ok', true, 'group_id', v_grupo, 'ronda_libre_id', v_card, 'nombre', v_nombre);
END;
$function$;
CREATE OR REPLACE FUNCTION public.cruce_siguiente_en_juego(p_match_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.tournament_bracket_matches m
      JOIN public.tournament_bracket_matches s
        ON s.tournament_id = m.tournament_id AND s.ronda = m.ronda + 1 AND s.posicion = m.posicion / 2
      LEFT JOIN public.tournament_groups g ON g.id = s.group_id
     WHERE m.id = p_match_id
       AND (s.ganador_player_id IS NOT NULL OR (g.ronda_libre_id IS NOT NULL AND public.tarjeta_jugada(g.ronda_libre_id))));
$function$;
CREATE OR REPLACE FUNCTION public.cupo_del_torneo_excedido(p_tournament_id uuid, p_entran integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE((
    SELECT t.max_players IS NOT NULL AND t.max_players > 0
           AND (SELECT count(*) FROM public.players p WHERE p.tournament_id = t.id AND p.status = 'approved')
               + p_entran > t.max_players
      FROM public.tournaments t WHERE t.id = p_tournament_id), false);
$function$;
CREATE OR REPLACE FUNCTION public.delete_tournament(p_tournament_id uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
  v_cards uuid[];
  v_codes text[];
  v_round_keys text[];
  v_player_keys text[];
  v_history uuid[];
  v_users uuid[];
BEGIN
  SELECT t.status INTO v_status FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN '{}'::uuid[];
  END IF;
  IF v_status NOT IN ('draft', 'open', 'in_progress') THEN
    RAISE EXCEPTION 'A closed tournament cannot be deleted' USING DETAIL = 'tournament_closed';
  END IF;

  -- Lock the cards before deciding which are exclusive: deleting both formats of an event at once, each delete would
  -- still see the other's groups and the shared card would be left behind. The second one waits and then sees it alone.
  PERFORM 1 FROM public.rondas_libres r
  WHERE r.id IN (SELECT g.ronda_libre_id FROM public.tournament_groups g WHERE g.tournament_id = p_tournament_id)
  ORDER BY r.id
  FOR UPDATE;

  SELECT coalesce(array_agg(DISTINCT g.ronda_libre_id), '{}') INTO v_cards
  FROM public.tournament_groups g
  WHERE g.tournament_id = p_tournament_id
    AND g.ronda_libre_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.tournament_groups o
      WHERE o.ronda_libre_id = g.ronda_libre_id AND o.tournament_id <> p_tournament_id
    );

  SELECT coalesce(array_agg(r.codigo), '{}') INTO v_codes FROM public.rondas_libres r WHERE r.id = ANY (v_cards);
  -- History keys, kept as text: the rounds and card players are gone after the delete.
  SELECT coalesce(array_agg(r.id::text), '{}') INTO v_round_keys FROM public.rounds r WHERE r.tournament_id = p_tournament_id;
  SELECT coalesce(array_agg(j.id::text), '{}') INTO v_player_keys
  FROM public.ronda_libre_jugadores j WHERE j.ronda_id = ANY (v_cards);

  SELECT coalesce(array_agg(hr.id), '{}') INTO v_history
  FROM public.historical_rounds hr
  WHERE (hr.metadata ? 'tournament_round_id' AND hr.metadata->>'tournament_round_id' = ANY (v_round_keys))
     OR (hr.metadata ? 'ronda_libre_jugador_id' AND hr.metadata->>'ronda_libre_jugador_id' = ANY (v_player_keys));

  DELETE FROM public.plan_outcomes po
  WHERE (po.historical_round_id = ANY (v_history) OR po.ronda_libre_id = ANY (v_cards))
    AND (po.historical_round_id IS NULL OR po.historical_round_id = ANY (v_history))
    AND (po.ronda_libre_id IS NULL OR po.ronda_libre_id = ANY (v_cards));

  UPDATE public.taiger_sessions SET tournament_id = NULL WHERE tournament_id = p_tournament_id;
  UPDATE public.taiger_sessions SET ronda_libre_id = NULL WHERE ronda_libre_id = ANY (v_cards);

  DELETE FROM public.tournament_drafts
  WHERE tournament_id = p_tournament_id OR pending_tournament_id = p_tournament_id;
  DELETE FROM public.tournaments WHERE id = p_tournament_id;
  -- After the tournament: tournament_groups.ronda_libre_id has no ON DELETE.
  DELETE FROM public.rondas_libres WHERE id = ANY (v_cards);
  DELETE FROM public.round_watchers WHERE ronda_codigo = ANY (v_codes);

  -- Last, by key: it also takes history that a tournament round finalized while this ran has already committed (group
  -- cards wait on the lock above). If a plan outcome hangs from such a row, its CHECK aborts the whole delete (nothing
  -- half-deleted) and a retry takes it.
  WITH gone AS (
    DELETE FROM public.historical_rounds hr
    WHERE (hr.metadata ? 'tournament_round_id' AND hr.metadata->>'tournament_round_id' = ANY (v_round_keys))
       OR (hr.metadata ? 'ronda_libre_jugador_id' AND hr.metadata->>'ronda_libre_jugador_id' = ANY (v_player_keys))
    RETURNING hr.user_id
  )
  SELECT coalesce(array_agg(DISTINCT gone.user_id), '{}') INTO v_users FROM gone;

  RETURN v_users;
END;
$function$;
CREATE OR REPLACE FUNCTION public.desarmar_llave(p_torneo uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_grupos_llave uuid[];
  v_cruces       integer;
  v_grupos       integer;
BEGIN
  PERFORM public.bloquear_llave(p_torneo);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || p_torneo::text, 0));

  PERFORM 1 FROM public.tournaments t WHERE t.id = p_torneo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'desarmar_llave: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Las filas de los grupos bajo candado ANTES del predicado (como en armar_llave: no se cruza con un inicio).
  PERFORM 1 FROM public.tournament_groups g WHERE g.tournament_id = p_torneo ORDER BY g.id FOR UPDATE;
  IF public.torneo_con_grupos_fijos(p_torneo) THEN
    RAISE EXCEPTION 'desarmar_llave: el torneo ya empezó' USING ERRCODE = 'P0003';
  END IF;

  SELECT COALESCE(array_agg(m.group_id), '{}') INTO v_grupos_llave
    FROM public.tournament_bracket_matches m WHERE m.tournament_id = p_torneo AND m.group_id IS NOT NULL;
  DELETE FROM public.tournament_bracket_matches WHERE tournament_id = p_torneo;
  GET DIAGNOSTICS v_cruces = ROW_COUNT;
  DELETE FROM public.tournament_groups WHERE id = ANY (v_grupos_llave) AND tournament_id = p_torneo;
  GET DIAGNOSTICS v_grupos = ROW_COUNT;

  RETURN jsonb_build_object('cruces', v_cruces, 'grupos', v_grupos);
END;
$function$;
CREATE OR REPLACE FUNCTION public.descartar_ronda_libre(p_codigo text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_creador uuid;
  v_es_demo boolean;
  v_estado text;
BEGIN
  SELECT id, creador_id, es_demo, estado INTO v_id, v_creador, v_es_demo, v_estado
  FROM public.rondas_libres
  WHERE codigo = p_codigo
  FOR UPDATE;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo OR auth.uid() IS NULL OR v_creador IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = v_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  -- Una ronda cerrada no se descarta: borrarla se lleva las tarjetas de todos y no tiene vuelta.
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- Alguien ya guardó su tarjeta de esta ronda en su historial (decisión de producto 24-nov): borrarla dejaría esa
  -- tarjeta apuntando a una ronda que no existe. Vale con la ronda aún en curso (otros siguen jugando).
  IF EXISTS (
    SELECT 1 FROM public.ronda_libre_jugadores j
    JOIN public.historical_rounds h
      ON h.metadata ? 'ronda_libre_jugador_id' AND h.metadata ->> 'ronda_libre_jugador_id' = j.id::text
    WHERE j.ronda_id = v_id
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda con tarjetas guardadas';
  END IF;

  BEGIN
    DELETE FROM public.rondas_libres WHERE id = v_id;
  EXCEPTION WHEN foreign_key_violation THEN
    -- p. ej. taiger_sessions (NO ACTION): la ronda tiene datos asociados.
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda con datos asociados';
  END;
END;
$function$;
CREATE OR REPLACE FUNCTION public.deshacer_adjudicacion_por_retiro(p_match_id uuid, p_jugador uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t      uuid;
  v_m      public.tournament_bracket_matches%ROWTYPE;
  v_status text;
BEGIN
  IF p_jugador IS NULL THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: falta el jugador' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  -- Los dos candados del orden de la llave ANTES de cualquier fila: `deshacer_decision_del_cruce` los vuelve a pedir
  -- (son reentrantes) y una fila tomada antes del de grupos invertiría el orden.
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF p_jugador IS DISTINCT FROM v_m.player_a_id AND p_jugador IS DISTINCT FROM v_m.player_b_id THEN
    RAISE EXCEPTION 'deshacer_adjudicacion_por_retiro: el jugador no juega este cruce' USING ERRCODE = '22023';
  END IF;
  IF NOT public.adjudicacion_automatica_en_contra(v_m.decision, v_m.decidido_por, v_m.ganador_player_id, p_jugador) THEN
    -- «comite»: un walkover/retiro en su contra que adjudicó el comité (no se toca). «sin-adjudicacion»: cualquier otro.
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL,
                              'motivo', CASE WHEN v_m.decidido_por IS NOT NULL AND v_m.decision IN ('walkover', 'retiro')
                                                 AND v_m.ganador_player_id IS DISTINCT FROM p_jugador
                                            THEN 'comite' ELSE 'sin-adjudicacion' END);
  END IF;
  SELECT status INTO v_status FROM public.players WHERE id = p_jugador FOR SHARE;
  IF v_status IS DISTINCT FROM 'approved' THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'retirado');
  END IF;
  RETURN public.deshacer_decision_del_cruce(p_match_id);
END;
$function$;
CREATE OR REPLACE FUNCTION public.deshacer_avance_llave(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t uuid;
  v_m public.tournament_bracket_matches%ROWTYPE;
  v_s public.tournament_bracket_matches%ROWTYPE;
  v_card uuid;
  v_grupo uuid;
BEGIN
  -- Primero el candado del torneo (leído sin candado de fila), después los de fila: el orden del guard.
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_avance_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  SELECT * INTO v_m FROM public.tournament_bracket_matches WHERE id = p_match_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_avance_llave: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.ganador_player_id IS NULL THEN
    RETURN jsonb_build_object('grupo_liberado', NULL, 'cambio', false);
  END IF;
  IF v_m.decision = 'bye' THEN
    RAISE EXCEPTION 'deshacer_avance_llave: un bye no se deshace' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s FROM public.tournament_bracket_matches
   WHERE tournament_id = v_m.tournament_id AND ronda = v_m.ronda + 1 AND posicion = v_m.posicion / 2
   FOR UPDATE;
  IF FOUND THEN
    IF v_s.ganador_player_id IS NOT NULL THEN
      RAISE EXCEPTION 'deshacer_avance_llave: el cruce siguiente ya está decidido' USING ERRCODE = 'P0003';
    END IF;
    IF v_s.group_id IS NOT NULL THEN
      SELECT g.ronda_libre_id INTO v_card FROM public.tournament_groups g WHERE g.id = v_s.group_id;
      -- Sin carrera con un golpe en vuelo: upsert_ronda_libre_scores toma la tarjeta FOR SHARE antes de escribir, así
      -- que este FOR UPDATE espera a que ese golpe confirme (y el EXISTS lo ve) y frena los siguientes hasta el commit.
      IF v_card IS NOT NULL THEN
        PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
      END IF;
      IF v_card IS NOT NULL AND public.tarjeta_jugada(v_card) THEN
        RAISE EXCEPTION 'deshacer_avance_llave: el cruce siguiente ya tiene golpes' USING ERRCODE = 'P0003';
      END IF;
      v_grupo := v_s.group_id;
    END IF;
    IF v_m.posicion % 2 = 0 THEN
      IF v_s.player_a_id IS DISTINCT FROM v_m.ganador_player_id AND v_s.player_a_id IS NOT NULL THEN
        RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, el lado siguiente tiene otro jugador' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_a_id = NULL, siembra_a = NULL, group_id = NULL WHERE id = v_s.id;
    ELSE
      IF v_s.player_b_id IS DISTINCT FROM v_m.ganador_player_id AND v_s.player_b_id IS NOT NULL THEN
        RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, el lado siguiente tiene otro jugador' USING ERRCODE = 'P0003';
      END IF;
      UPDATE public.tournament_bracket_matches SET player_b_id = NULL, siembra_b = NULL, group_id = NULL WHERE id = v_s.id;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.tournament_bracket_matches
                 WHERE tournament_id = v_m.tournament_id AND ronda > v_m.ronda) THEN
    RAISE EXCEPTION 'deshacer_avance_llave: llave inconsistente, falta el cruce siguiente' USING ERRCODE = 'P0003';
  END IF;

  UPDATE public.tournament_bracket_matches
     SET ganador_player_id = NULL, decision = NULL, resultado = NULL, decidido_at = NULL, decidido_por = NULL
   WHERE id = p_match_id;
  RETURN jsonb_build_object('grupo_liberado', v_grupo, 'cambio', true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.deshacer_decision_del_cruce(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t     uuid;
  v_res   jsonb;
  v_grupo uuid;
  v_card  uuid;
BEGIN
  SELECT tournament_id INTO v_t FROM public.tournament_bracket_matches WHERE id = p_match_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_decision_del_cruce: el cruce no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  BEGIN
    v_res := public.deshacer_avance_llave(p_match_id);
    v_grupo := NULLIF(v_res->>'grupo_liberado', '')::uuid;
    IF v_grupo IS NOT NULL THEN
      SELECT ronda_libre_id INTO v_card FROM public.tournament_groups WHERE id = v_grupo FOR UPDATE;
      -- `deshacer_avance_llave` ya lo comprobó bajo este mismo candado; se repite junto al borrado para que esta
      -- función no dependa de cómo lo haga la otra: una tarjeta con juego nunca se borra.
      IF v_card IS NOT NULL THEN
        PERFORM 1 FROM public.rondas_libres WHERE id = v_card FOR UPDATE;
        IF public.tarjeta_jugada(v_card) THEN
          RAISE EXCEPTION 'deshacer_decision_del_cruce: la tarjeta del cruce siguiente tiene juego' USING ERRCODE = 'P0003';
        END IF;
      END IF;
      UPDATE public.tournament_group_players SET jugador_ronda_id = NULL WHERE group_id = v_grupo;
      UPDATE public.tournament_groups SET ronda_libre_id = NULL WHERE id = v_grupo;
      IF v_card IS NOT NULL THEN
        DELETE FROM public.rondas_libres WHERE id = v_card;
      END IF;
      DELETE FROM public.tournament_group_players WHERE group_id = v_grupo;
      DELETE FROM public.tournament_groups WHERE id = v_grupo;
    END IF;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('cambio', false, 'grupo_descartado', NULL, 'motivo', 'con-datos');
  END;
  RETURN jsonb_build_object('cambio', COALESCE((v_res->>'cambio')::boolean, false), 'grupo_descartado', v_grupo, 'motivo', NULL);
END;
$function$;
CREATE OR REPLACE FUNCTION public.deshacer_retiro(p_tournament_id uuid, p_player_ids uuid[], p_tope_equipo integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_n          integer := cardinality(p_player_ids);
  v_tstatus    text;
  v_en_juego   boolean;
  v_por_grupos boolean := false;
  v_en_grupo   boolean := false;   -- la tarjeta vigente es la del grupo (ronda 1 de un torneo por grupos)
  v_cards      uuid[] := '{}';
  v_vigente    integer;
  v_sin_vig    uuid[] := '{}';   -- ids sin tarjeta de la ronda vigente (pero con una anterior): se les crea
  v_r          jsonb;
  v_id         uuid;
  v_grupo      record;
BEGIN
  IF p_tournament_id IS NULL OR p_player_ids IS NULL OR cardinality(p_player_ids) = 0
     OR array_position(p_player_ids, NULL) IS NOT NULL OR (p_tope_equipo IS NOT NULL AND p_tope_equipo < 1) THEN
    RAISE EXCEPTION 'deshacer_retiro: p_tournament_id y p_player_ids son obligatorios' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_player_ids) AS x) <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: p_player_ids repetidos' USING ERRCODE = '22023';
  END IF;

  -- ── Locks 1-2: torneo ─────────────────────────────────────────────────────────────────────────────────────
  PERFORM pg_advisory_xact_lock(hashtextextended('grupos:' || p_tournament_id::text, 0));
  SELECT t.status INTO v_tstatus FROM public.tournaments t WHERE t.id = p_tournament_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo no existe' USING ERRCODE = 'P0002';
  END IF;
  IF v_tstatus IN ('closed', 'published', 'finished') THEN
    RAISE EXCEPTION 'deshacer_retiro: el torneo está cerrado' USING ERRCODE = 'P0003', HINT = 'torneo_cerrado';
  END IF;
  v_en_juego := COALESCE(public.torneo_con_grupos_fijos(p_tournament_id), false);

  -- ── Lock 3: las tarjetas de grupo de los ids (en juego, ronda 1 de un torneo que se anota por grupos) ─────
  -- tournament_group_players no cambia en juego fuera de colocar (triggers grupos_fijos_*), que espera el advisory.
  IF v_en_juego THEN
    v_por_grupos := EXISTS (SELECT 1 FROM public.tournament_groups g
                             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL);
    -- Ronda vigente = la mayor con tarjetas (startNextRound); sin tarjetas, la 1. round_number null = 1.
    SELECT COALESCE(max(COALESCE(r.round_number, 1)), 1) INTO v_vigente
      FROM public.rounds r WHERE r.tournament_id = p_tournament_id;
    -- Las tarjetas de grupo son de la ronda 1: desde la 2 la vigente es su fila de `rounds`.
    v_en_grupo := v_por_grupos AND v_vigente = 1;
    IF v_en_grupo THEN
      v_cards := ARRAY(SELECT DISTINCT g.ronda_libre_id
                         FROM public.tournament_group_players gp
                         JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
                        WHERE gp.player_id = ANY (p_player_ids) AND g.ronda_libre_id IS NOT NULL);
      PERFORM 1 FROM public.rondas_libres rl WHERE rl.id = ANY (v_cards) ORDER BY rl.id FOR NO KEY UPDATE;
    END IF;
  END IF;

  -- ── Lock 4: players ───────────────────────────────────────────────────────────────────────────────────────
  PERFORM 1 FROM public.players p
   WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids)
   ORDER BY p.id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM public.players p
       WHERE p.tournament_id = p_tournament_id AND p.id = ANY (p_player_ids) AND p.status = 'withdrawn') <> v_n THEN
    RAISE EXCEPTION 'deshacer_retiro: no todos están retirados' USING ERRCODE = 'P0003', HINT = 'estado_cambio';
  END IF;

  IF v_en_juego THEN
    -- ── Su tarjeta vigente ──────────────────────────────────────────────────────────────────────────────────
    IF v_en_grupo THEN
      -- Al menos una fila válida por jugador (puede estar en dos grupos: la llave). En la llave, también vale un cruce
      -- suyo sin ganador (el bye que espera rival nunca tuvo grupo: su tarjeta nace cuando el rival exista) o uno que
      -- perdió por la adjudicación automática de su retiro (`adjudicacion_automatica_en_contra`: la ruta la deshace
      -- después). Sin candado de la llave: tomarlo aquí invertiría su orden (llave → grupos).
      IF (SELECT count(DISTINCT x.player_id) FROM (
            SELECT gp.player_id
              FROM public.tournament_group_players gp
              JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
              JOIN public.ronda_libre_jugadores j ON j.id = gp.jugador_ronda_id AND j.ronda_id = g.ronda_libre_id
             WHERE gp.player_id = ANY (p_player_ids)
            UNION ALL
            SELECT m.player_id
              FROM unnest(p_player_ids) AS m(player_id)
             WHERE EXISTS (SELECT 1 FROM public.tournament_bracket_matches b
                            WHERE b.tournament_id = p_tournament_id
                              AND m.player_id IN (b.player_a_id, b.player_b_id)
                              AND (b.ganador_player_id IS NULL
                                   OR public.adjudicacion_automatica_en_contra(
                                        b.decision, b.decidido_por, b.ganador_player_id, m.player_id)))
          ) x) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno no tiene su fila en la tarjeta de un grupo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
    ELSE
      -- Torneo por grupos desde la ronda 2: antes que su `rounds`, que siga en un grupo del torneo con su fila. El WD
      -- que D13 soltó del grupo (foursome) conserva su `rounds` de la 1, y asegurar_tarjeta_vigente le daría la
      -- vigente sin pasar por colocar.
      IF v_por_grupos AND (SELECT count(DISTINCT gp.player_id)
                             FROM public.tournament_group_players gp
                             JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
                            WHERE gp.player_id = ANY (p_player_ids) AND gp.jugador_ronda_id IS NOT NULL) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno ya no está en un grupo del torneo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      PERFORM 1 FROM public.rounds r
       WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
         AND COALESCE(r.round_number, 1) = v_vigente
       ORDER BY r.id FOR UPDATE;
      -- Una tarjeta en alguna ronda hasta la vigente: quien nunca tuvo tarjeta no vuelve.
      IF (SELECT count(DISTINCT r.player_id) FROM public.rounds r
           WHERE r.tournament_id = p_tournament_id AND r.player_id = ANY (p_player_ids)
             AND COALESCE(r.round_number, 1) <= v_vigente) <> v_n THEN
        RAISE EXCEPTION 'deshacer_retiro: alguno nunca tuvo tarjeta en este torneo'
          USING ERRCODE = 'P0003', HINT = 'sin_tarjeta';
      END IF;
      -- Los que no tienen la de la vigente (retirados entre rondas): se les crea después del UPDATE.
      v_sin_vig := ARRAY(SELECT x FROM unnest(p_player_ids) AS x
                          WHERE NOT EXISTS (SELECT 1 FROM public.rounds r
                                             WHERE r.tournament_id = p_tournament_id AND r.player_id = x
                                               AND COALESCE(r.round_number, 1) = v_vigente)
                          ORDER BY x);
    END IF;

    -- ── Tope del equipo: el mismo predicado que colocar (el cupo del torneo no se mira; ver arriba) ─────────
    IF v_por_grupos AND p_tope_equipo IS NOT NULL THEN
      FOR v_grupo IN
        SELECT gp.group_id, count(*)::integer AS entran
          FROM public.tournament_group_players gp
          JOIN public.tournament_groups g ON g.id = gp.group_id AND g.tournament_id = p_tournament_id
         WHERE gp.player_id = ANY (p_player_ids) GROUP BY gp.group_id
      LOOP
        IF public.equipo_excede_su_tope(v_grupo.group_id, v_grupo.entran, p_tope_equipo) THEN
          RAISE EXCEPTION 'deshacer_retiro: el equipo ya está completo' USING ERRCODE = 'P0003', HINT = 'equipo_lleno';
        END IF;
      END LOOP;
    END IF;
  END IF;

  UPDATE public.players
     SET status = 'approved', status_reason = NULL, status_changed_at = now()
   WHERE tournament_id = p_tournament_id AND id = ANY (p_player_ids) AND status = 'withdrawn';

  -- Tarjeta de la ronda vigente para quien volvió sin ella (misma transacción: todo o nada).
  FOREACH v_id IN ARRAY v_sin_vig LOOP
    v_r := public.asegurar_tarjeta_vigente(p_tournament_id, v_id);
    IF (v_r->>'ok')::boolean IS DISTINCT FROM true AND v_r->>'reason' IS DISTINCT FROM 'round_not_in_play' THEN
      -- Inalcanzable con los locks de arriba (aprobado recién, torneo abierto); si pasa, no vuelve sin tarjeta. Solo el
      -- motivo (un código fijo) va al detalle, nunca el jsonb.
      RAISE EXCEPTION 'deshacer_retiro: no se pudo dar la tarjeta de la ronda vigente'
        USING ERRCODE = 'P0003', HINT = 'sin_tarjeta', DETAIL = COALESCE(v_r->>'reason', 'sin motivo');
    END IF;
  END LOOP;
  RETURN v_n;
END;
$function$;
CREATE OR REPLACE FUNCTION public.deshacer_tarjeta_del_cruce(p_group_id uuid, p_ronda_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT public.soltar_tarjeta_del_cruce(p_group_id, p_ronda_id, true);
$function$;
CREATE OR REPLACE FUNCTION public.editar_handicap_inscrito(p_player_id uuid, p_esperado numeric, p_valor numeric, p_tocar_tarjeta boolean, p_handicap_tarjeta numeric, p_base jsonb, p_equipos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_base       jsonb := COALESCE(p_base, '[]'::jsonb);
  v_equipos    jsonb := COALESCE(p_equipos, '[]'::jsonb);
  v_ids        uuid[];
  v_bloqueados integer;
  v_torneo     uuid;
  v_esperadas  integer;
  v_n          integer;
  v_tarjetas   integer := 0;
  v_e          jsonb;
BEGIN
  -- Forma de los parámetros.
  IF p_player_id IS NULL THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: p_player_id es null';
  END IF;
  IF p_tocar_tarjeta IS NULL THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: p_tocar_tarjeta es null';
  END IF;
  IF NOT p_tocar_tarjeta AND p_handicap_tarjeta IS NOT NULL THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: p_handicap_tarjeta sin p_tocar_tarjeta';
  END IF;
  IF jsonb_typeof(v_base) <> 'array' OR jsonb_typeof(v_equipos) <> 'array' THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: p_base y p_equipos deben ser arrays';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_base) b
              WHERE jsonb_typeof(b) <> 'object' OR NOT (b ? 'player_id') OR NOT (b ? 'esperado')
                 OR jsonb_typeof(b->'player_id') <> 'string'
                 OR jsonb_typeof(b->'esperado') NOT IN ('number', 'null')) THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: entrada de p_base mal formada';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_equipos) e
              WHERE jsonb_typeof(e) <> 'object' OR NOT (e ? 'equipo_id') OR NOT (e ? 'handicap_equipo')
                 OR NOT (e ? 'handicap_equipo_juego')
                 OR jsonb_typeof(e->'equipo_id') <> 'string'
                 OR jsonb_typeof(e->'handicap_equipo') NOT IN ('number', 'null')
                 OR jsonb_typeof(e->'handicap_equipo_juego') NOT IN ('number', 'null')) THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: entrada de p_equipos mal formada';
  END IF;

  -- El editado más la base, sin repetidos.
  v_ids := ARRAY(SELECT (b->>'player_id')::uuid FROM jsonb_array_elements(v_base) b) || p_player_id;
  IF cardinality(v_ids) <> (SELECT count(DISTINCT x) FROM unnest(v_ids) x) THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: player repetido en p_base (o el editado está en p_base)';
  END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(v_equipos) e)
     <> (SELECT count(DISTINCT (e->>'equipo_id')::uuid) FROM jsonb_array_elements(v_equipos) e) THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: equipo repetido en p_equipos';
  END IF;

  -- Bloqueo en orden fijo (dos ediciones simultáneas de compañeros no se cruzan en deadlock).
  PERFORM 1 FROM public.players p WHERE p.id = ANY (v_ids) ORDER BY p.id FOR NO KEY UPDATE;
  GET DIAGNOSTICS v_bloqueados = ROW_COUNT;
  IF v_bloqueados <> cardinality(v_ids) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto');
  END IF;

  SELECT p.tournament_id INTO v_torneo FROM public.players p WHERE p.id = p_player_id;
  IF EXISTS (SELECT 1 FROM public.players p WHERE p.id = ANY (v_ids) AND p.tournament_id IS DISTINCT FROM v_torneo) THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: p_base trae un jugador de otro torneo';
  END IF;

  -- Control optimista: todo lo que el plan leyó sigue igual.
  IF NOT EXISTS (SELECT 1 FROM public.players p
                  WHERE p.id = p_player_id AND p.handicap_at_registration IS NOT DISTINCT FROM p_esperado)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_base) b
                  JOIN public.players p ON p.id = (b->>'player_id')::uuid
                 WHERE p.handicap_at_registration IS DISTINCT FROM (b->>'esperado')::numeric) THEN
    RETURN jsonb_build_object('ok', false, 'motivo', 'conflicto');
  END IF;

  -- Escrituras.
  UPDATE public.players SET handicap_at_registration = p_valor WHERE id = p_player_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'editar_handicap_inscrito: players actualizó % filas (esperaba 1)', v_n;
  END IF;

  IF p_tocar_tarjeta THEN
    SELECT count(DISTINCT tgp.jugador_ronda_id) INTO v_esperadas
      FROM public.tournament_group_players tgp
     WHERE tgp.player_id = p_player_id AND tgp.jugador_ronda_id IS NOT NULL;
    IF v_esperadas = 0 THEN
      RAISE EXCEPTION 'editar_handicap_inscrito: p_tocar_tarjeta sin tarjeta enlazada';
    END IF;
    UPDATE public.ronda_libre_jugadores rlj
       SET handicap = p_handicap_tarjeta, handicap_de_inscripcion = true
     WHERE rlj.id IN (SELECT tgp.jugador_ronda_id FROM public.tournament_group_players tgp
                       WHERE tgp.player_id = p_player_id AND tgp.jugador_ronda_id IS NOT NULL);
    GET DIAGNOSTICS v_tarjetas = ROW_COUNT;
    IF v_tarjetas <> v_esperadas THEN
      RAISE EXCEPTION 'editar_handicap_inscrito: tarjeta actualizó % filas (esperaba %)', v_tarjetas, v_esperadas;
    END IF;
  END IF;

  FOR v_e IN SELECT e FROM jsonb_array_elements(v_equipos) e LOOP
    UPDATE public.ronda_equipos re
       SET handicap_equipo = (v_e->>'handicap_equipo')::numeric,
           handicap_equipo_juego = (v_e->>'handicap_equipo_juego')::smallint
     WHERE re.id = (v_e->>'equipo_id')::uuid
       AND EXISTS (SELECT 1 FROM public.tournament_groups tg
                    WHERE tg.ronda_libre_id = re.ronda_id AND tg.tournament_id = v_torneo);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'editar_handicap_inscrito: el equipo % no es de un grupo del torneo (% filas)',
        v_e->>'equipo_id', v_n;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'tarjetas', v_tarjetas, 'equipos', jsonb_array_length(v_equipos));
END;
$function$;
CREATE OR REPLACE FUNCTION public.editar_jugadores_skins(p_ronda_id uuid, p_jugadores jsonb, p_congelado jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda rondas_libres%ROWTYPE;
  v_ids uuid[];
  v_creador_fila uuid;
  v_j jsonb;
  v_id uuid;
BEGIN
  SELECT * INTO v_ronda FROM rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  -- Una ronda demo es de solo lectura (rlj_demo_readonly_*): esta función es definer y no pasa por esas políticas.
  IF NOT FOUND OR v_ronda.formato_juego IS DISTINCT FROM 'skins' OR v_ronda.estado IS DISTINCT FROM 'en_curso'
     OR v_ronda.es_demo THEN
    RAISE EXCEPTION 'SKINS_NO_EXISTE: la ronda no existe, no es Skins, ya terminó o es demo.' USING ERRCODE = 'P0002';
  END IF;

  -- Con la ronda tomada, un primer golpe en vuelo ya terminó (o espera a que esto termine). La marca es permanente:
  -- borrar el único golpe no reabre la edición. Un punto especial o un retiro también cuentan como empezado.
  IF public.skins_ronda_empezada(p_ronda_id) THEN
    RAISE EXCEPTION 'SKINS_CONGELADO: el Skins ya empezó (golpe, X, punto especial o retiro). Ya no se editan los jugadores.' USING ERRCODE = 'P0003';
  END IF;

  IF jsonb_typeof(p_jugadores) IS DISTINCT FROM 'array' OR jsonb_array_length(p_jugadores) = 0
     OR jsonb_typeof(p_congelado) IS DISTINCT FROM 'object' OR jsonb_typeof(v_ronda.reglas_juego) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: faltan los jugadores o lo congelado.' USING ERRCODE = 'P0001';
  END IF;

  SELECT array_agg((e ->> 'id')::uuid ORDER BY o) INTO v_ids FROM jsonb_array_elements(p_jugadores) WITH ORDINALITY AS x(e, o);
  IF array_position(v_ids, NULL) IS NOT NULL OR (SELECT count(DISTINCT u) FROM unnest(v_ids) u) <> cardinality(v_ids) THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: los jugadores no calzan (ids vacíos o repetidos).' USING ERRCODE = 'P0001';
  END IF;

  -- Un id de otra ronda no se roba.
  IF EXISTS (SELECT 1 FROM ronda_libre_jugadores WHERE id = ANY (v_ids) AND ronda_id <> p_ronda_id) THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: un jugador es de otra ronda.' USING ERRCODE = 'P0001';
  END IF;

  -- La tarjeta del creador sigue y sigue primera (es la que anota y la del historial).
  SELECT id INTO v_creador_fila FROM ronda_libre_jugadores
  WHERE ronda_id = p_ronda_id AND user_id = v_ronda.creador_id
  ORDER BY created_at LIMIT 1;
  IF v_creador_fila IS NULL OR v_ids[1] IS DISTINCT FROM v_creador_fila THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: el creador no se saca ni cambia de lugar.' USING ERRCODE = 'P0001';
  END IF;

  -- Una tarjeta con cuenta (la del creador o una ya tomada) no se borra.
  IF EXISTS (SELECT 1 FROM ronda_libre_jugadores
             WHERE ronda_id = p_ronda_id AND NOT (id = ANY (v_ids))
               AND (user_id IS NOT NULL OR pending_user_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: no se saca a un jugador con cuenta.' USING ERRCODE = 'P0001';
  END IF;

  -- Un jugador nuevo entra sin cuenta (#581).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_jugadores) e
             WHERE NOT EXISTS (SELECT 1 FROM ronda_libre_jugadores j WHERE j.id = (e ->> 'id')::uuid)
               AND NULLIF(e ->> 'user_id', '') IS NOT NULL) THEN
    RAISE EXCEPTION 'SKINS_EDICION_INVALIDA: un jugador nuevo no entra con cuenta.' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM ronda_libre_jugadores WHERE ronda_id = p_ronda_id AND NOT (id = ANY (v_ids));

  FOR v_j IN SELECT e FROM jsonb_array_elements(p_jugadores) e LOOP
    v_id := (v_j ->> 'id')::uuid;
    UPDATE ronda_libre_jugadores SET
      nombre = v_j ->> 'nombre',
      handicap = (v_j ->> 'handicap')::numeric,
      tees = v_j ->> 'tees',
      -- La pantalla no lee la cuenta sugerida (no tiene poderes y nadie la muestra): sin la clave se conserva la que
      -- había; un invitado nunca la lleva (la misma regla que perfilSugerido al crear).
      perfil_sugerido_id = CASE
        WHEN COALESCE((v_j ->> 'is_guest')::boolean, false) OR NULLIF(v_j ->> 'telefono_invitado', '') IS NOT NULL
             OR NULLIF(v_j ->> 'nombre_invitado', '') IS NOT NULL THEN NULL
        WHEN v_j ? 'perfil_sugerido_id' THEN NULLIF(v_j ->> 'perfil_sugerido_id', '')::uuid
        ELSE perfil_sugerido_id
      END,
      is_guest = COALESCE((v_j ->> 'is_guest')::boolean, false),
      telefono_invitado = v_j ->> 'telefono_invitado',
      nombre_invitado = v_j ->> 'nombre_invitado'
    WHERE id = v_id AND ronda_id = p_ronda_id;
    IF NOT FOUND THEN
      INSERT INTO ronda_libre_jugadores (
        id, ronda_id, nombre, user_id, perfil_sugerido_id, scores, handicap, tees, is_guest, telefono_invitado, nombre_invitado
      ) VALUES (
        v_id, p_ronda_id, v_j ->> 'nombre', NULL, NULLIF(v_j ->> 'perfil_sugerido_id', '')::uuid, '{}'::jsonb,
        (v_j ->> 'handicap')::numeric, v_j ->> 'tees', COALESCE((v_j ->> 'is_guest')::boolean, false),
        v_j ->> 'telefono_invitado', v_j ->> 'nombre_invitado'
      );
    END IF;
  END LOOP;

  -- La config queda la guardada: solo cambian jugadorIds y lo congelado.
  UPDATE rondas_libres
  SET reglas_juego = v_ronda.reglas_juego || jsonb_build_object('jugadorIds', to_jsonb(v_ids), 'congelado', p_congelado)
  WHERE id = p_ronda_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.eliminar_cuenta(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_bloqueos text[] := ARRAY[]::text[];
  c_anonimo  CONSTANT text := 'Jugador eliminado';
BEGIN
  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR session_user <> 'authenticator') THEN
    RAISE EXCEPTION 'FORBIDDEN: eliminar_cuenta solo corre con service role' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'eliminar_cuenta: p_user_id es obligatorio' USING ERRCODE = '22004';
  END IF;

  -- Idempotente: un reintento tras un éxito no es un error.
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RETURN jsonb_build_object('ok', true, 'bloqueos', '[]'::jsonb);
  END IF;

  -- Candado antes de mirar: quien se inscriba en su torneo o se una a su ronda mientras tanto toma
  -- FOR KEY SHARE sobre la misma fila y espera; al seguir, los EXISTS de abajo ya lo ven.
  PERFORM 1 FROM tournaments WHERE organizer_id = p_user_id FOR UPDATE;
  PERFORM 1 FROM rondas_libres WHERE creador_id = p_user_id FOR UPDATE;

  IF EXISTS (
    SELECT 1
    FROM tournaments t
    WHERE t.organizer_id = p_user_id
      AND EXISTS (
        SELECT 1 FROM players pl
        WHERE pl.tournament_id = t.id
          AND pl.user_id IS DISTINCT FROM p_user_id
      )
  ) THEN
    v_bloqueos := v_bloqueos || 'organiza_torneos_con_otros';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM rondas_libres r
    WHERE r.creador_id = p_user_id
      AND EXISTS (
        SELECT 1 FROM ronda_libre_jugadores j
        WHERE j.ronda_id = r.id
          AND j.user_id IS NOT NULL
          AND j.user_id <> p_user_id
      )
  ) THEN
    v_bloqueos := v_bloqueos || 'creo_rondas_con_otros';
  END IF;

  IF array_length(v_bloqueos, 1) > 0 THEN
    RETURN jsonb_build_object('ok', false, 'bloqueos', to_jsonb(v_bloqueos));
  END IF;

  -- Sus sesiones del coach apuntan a sus rondas y torneos (NO ACTION).
  DELETE FROM taiger_sessions WHERE user_id = p_user_id;

  -- Sus torneos: sin otros jugadores (verificado arriba). Arrastra grupos, players, rounds y hole_scores.
  DELETE FROM tournaments WHERE organizer_id = p_user_id;

  -- Rondas ajenas que él administraba (rondas_libres.admin_user_id → auth.users es NO ACTION). Va ANTES de tocar
  -- tarjetas: la ronda antes que el jugador, el mismo orden que upsert_ronda_libre_scores (si no, deadlock con un
  -- guardado de golpes en esa ronda; migración 20261118120000).
  UPDATE rondas_libres
  SET    admin_user_id = NULL, admin_mode = false
  WHERE  admin_user_id = p_user_id
    AND  creador_id IS DISTINCT FROM p_user_id;

  -- Su inscripción en torneos ajenos (sus rounds/hole_scores sostienen el leaderboard y los premios): se
  -- desvincula y se anonimiza. Va ANTES de tocar tarjetas: players antes que ronda_libre_jugadores, el mismo orden
  -- que editar_handicap_inscrito (si no, deadlock con un cambio de hándicap del inscrito; migración 20261120100000). players exige user_id XOR pending_user_id (CHECK): queda como invitado con un id nuevo
  -- que nadie conoce, así que nadie puede reclamar esa tarjeta.
  UPDATE players
  SET    user_id = NULL, pending_user_id = gen_random_uuid(), player_name = c_anonimo
  WHERE  user_id = p_user_id OR pending_user_id = p_user_id;

  -- Su tarjeta en rondas ajenas: se desvincula y se anonimiza, no se borra (best ball, match play y el
  -- grupo de un torneo ajeno dependen de esa fila).
  UPDATE ronda_libre_jugadores j
  SET    user_id = NULL, pending_user_id = NULL, nombre = c_anonimo,
         nombre_invitado = NULL, telefono_invitado = NULL
  WHERE  j.user_id = p_user_id
    AND  NOT EXISTS (SELECT 1 FROM rondas_libres r WHERE r.id = j.ronda_id AND r.creador_id = p_user_id);

  -- Reclamos pendientes a su nombre en rondas libres (sin FK): que no apunten a una cuenta que ya no existe.
  UPDATE ronda_libre_jugadores SET pending_user_id = NULL WHERE pending_user_id = p_user_id;

  -- Tarjetas en que un creador lo eligió como rival (perfil_sugerido_id): cambia SOLO `nombre` (copiado
  -- del perfil al elegirlo en el buscador) por c_anonimo, y SOLO en filas sin cuenta vinculada (user_id y
  -- pending_user_id NULL; los reclamos a su nombre se limpiaron en el UPDATE anterior). No toca
  -- nombre_invitado, telefono_invitado, puntajes ni perfil_sugerido_id: ese lo deja en NULL el
  -- ON DELETE SET NULL cuando se borra el perfil, más abajo.
  UPDATE ronda_libre_jugadores SET nombre = c_anonimo
  WHERE  perfil_sugerido_id = p_user_id AND user_id IS NULL AND pending_user_id IS NULL;

  -- Las rondas libres que creó: sin otros usuarios (verificado arriba). Arrastra sus filas y las de
  -- sus invitados (ronda_libre_jugadores.user_id → profiles es NO ACTION).
  DELETE FROM rondas_libres WHERE creador_id = p_user_id;

  -- Arrastra profiles y todo lo que cuelga de profiles o de auth.users (CASCADE / SET NULL).
  DELETE FROM auth.users WHERE id = p_user_id;

  RETURN jsonb_build_object('ok', true, 'bloqueos', '[]'::jsonb);
END;
$function$;
CREATE OR REPLACE FUNCTION public.enroll_player(p_tournament_id uuid, p_kind text, p_user_id uuid, p_guest_name text, p_handicap numeric, p_category_id uuid, p_genero text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_max       integer;
  v_approved  integer;
  v_player_id uuid;
  v_genero    text;
BEGIN
  -- Sólo M/F entran; cualquier otra cosa se guarda como NULL (desconocido).
  v_genero := CASE WHEN p_genero IN ('M', 'F') THEN p_genero ELSE NULL END;

  -- Lock de la fila del torneo: serializa las inscripciones concurrentes del
  -- mismo torneo. Mientras esta transacción no comitee, otra alta al mismo
  -- torneo espera acá → el conteo de cupo de abajo es atómico.
  SELECT max_players INTO v_max
  FROM tournaments
  WHERE id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_data', 'message', 'Torneo no encontrado.');
  END IF;

  -- Cupo (atómico bajo el lock). Sólo inscritos activos ('approved') ocupan cupo.
  IF v_max IS NOT NULL AND v_max > 0 THEN
    SELECT count(*) INTO v_approved
    FROM players
    WHERE tournament_id = p_tournament_id AND status = 'approved';

    IF v_approved >= v_max THEN
      RETURN jsonb_build_object(
        'ok', false,
        'reason', 'tournament_full',
        'message', format('El torneo alcanzó su cupo máximo (%s jugadores). Amplía el cupo máximo del torneo para agregar más.', v_max)
      );
    END IF;
  END IF;

  BEGIN
    IF p_kind = 'registered' THEN
      INSERT INTO players (tournament_id, user_id, category_id, handicap_at_registration, status, genero)
      VALUES (p_tournament_id, p_user_id, p_category_id, p_handicap, 'approved', v_genero)
      RETURNING id INTO v_player_id;
    ELSE
      INSERT INTO players (tournament_id, pending_user_id, player_name, category_id, handicap_at_registration, status, genero)
      VALUES (p_tournament_id, gen_random_uuid(), p_guest_name, p_category_id, p_handicap, 'approved', v_genero)
      RETURNING id INTO v_player_id;
    END IF;
  EXCEPTION
    WHEN unique_violation THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_registered', 'message', 'Ya estás inscrito en este torneo.');
    WHEN check_violation OR not_null_violation THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid_data', 'message', 'Faltan datos en el perfil. Verifica que haya nombre y handicap configurados.');
  END;

  -- La tarjeta de la RONDA VIGENTE en la MISMA transacción (si falla, se revierte el jugador).
  -- Antes era siempre la ronda 1: un alta con la ronda 2 en juego anotaba en la ronda 1.
  PERFORM public.asegurar_tarjeta_vigente(p_tournament_id, v_player_id);

  RETURN jsonb_build_object('ok', true, 'player_id', v_player_id);
END;
$function$;
CREATE OR REPLACE FUNCTION public.equipo_excede_su_tope(p_group_id uuid, p_entran integer, p_max integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT (SELECT count(*) FROM public.tournament_group_players gp JOIN public.players p ON p.id = gp.player_id
           WHERE gp.group_id = p_group_id AND p.status = 'approved') + p_entran > p_max;
$function$;
CREATE OR REPLACE FUNCTION public.es_tabla_stableford_valida(t jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
  claves text[] := ARRAY['double_or_worse', 'bogey', 'par', 'birdie', 'eagle', 'albatross_or_better'];
  k text;
  v numeric;
  anterior numeric := NULL;
BEGIN
  IF t IS NULL OR jsonb_typeof(t) <> 'object' THEN
    RETURN false;
  END IF;
  FOREACH k IN ARRAY claves LOOP
    IF jsonb_typeof(t -> k) IS DISTINCT FROM 'number' THEN
      RETURN false;
    END IF;
    v := (t ->> k)::numeric;
    IF v <> trunc(v) OR v < -99 OR v > 99 THEN
      RETURN false;
    END IF;
    IF anterior IS NOT NULL AND v <= anterior THEN
      RETURN false;
    END IF;
    anterior := v;
  END LOOP;
  RETURN true;
END;
$function$;
CREATE OR REPLACE FUNCTION public.escribir_handicap_de_equipo_de_club(p_codigo text, p_equipo_id uuid, p_handicap integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_admin_user uuid;
  v_holes integer;
  v_modo text;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_terminado_at timestamptz;
  v_hcp numeric;
  v_hcp_juego smallint;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- Mismo orden de locks que terminar/reabrir (ronda y después equipo): un «terminar» y esta escritura se ordenan.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id, rl.admin_user_id, COALESCE(rl.holes, 18), rl.modo_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador, v_admin_user, v_holes, v_modo
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.terminado_at, re.handicap_equipo, re.handicap_equipo_juego
      INTO v_equipo_id, v_origen, v_anotador, v_terminado_at, v_hcp, v_hcp_juego
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador o creador NULL, `=` daría NULL y el IF no cortaría.
  IF v_admin_mode IS TRUE THEN
    IF v_creador IS DISTINCT FROM v_uid AND v_admin_user IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
    END IF;
  ELSIF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- En gross el equipo de club no lleva número (handicapsDeEquipoDeClub(null)).
  IF v_modo IS DISTINCT FROM 'neto' THEN
    RAISE EXCEPTION 'HANDICAP_INVALIDO' USING ERRCODE = '22023', DETAIL = 'ronda_gross';
  END IF;
  -- esHandicapDeClubValido: entero de 0 a 2 por hoyo (36 en 18, 18 en 9). El entero lo garantiza el tipo.
  IF p_handicap IS NULL OR p_handicap < 0 OR p_handicap > 2 * v_holes THEN
    RAISE EXCEPTION 'HANDICAP_INVALIDO' USING ERRCODE = '22023', DETAIL = 'handicap_fuera_de_rango';
  END IF;

  -- Ya tiene ese número: reintento de una escritura cuya respuesta se perdió. ok sin tocar la fila (aunque esté
  -- terminado: no cambia nada).
  IF v_hcp IS NOT DISTINCT FROM p_handicap::numeric AND v_hcp_juego IS NOT DISTINCT FROM p_handicap::smallint THEN
    RETURN jsonb_build_object('estado', 'ok', 'handicap', p_handicap);
  END IF;

  -- Terminado: su resultado ya se cerró. Se corrige reabriendo primero.
  IF v_terminado_at IS NOT NULL THEN
    RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
  END IF;

  UPDATE public.ronda_equipos
  SET handicap_equipo = p_handicap, handicap_equipo_juego = p_handicap::smallint
  WHERE id = v_equipo_id;

  RETURN jsonb_build_object('estado', 'ok', 'handicap', p_handicap);
END;
$function$;
CREATE OR REPLACE FUNCTION public.escritura_de_tarjeta_de_torneo(p_ronda_id uuid, p_turno integer)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_admin_mode boolean;
  v_admin uuid;
  v_turno integer;
  v_previos uuid[];
BEGIN
  SELECT rl.admin_mode, rl.admin_user_id, rl.anotador_turno, rl.anotadores_previos
    INTO v_admin_mode, v_admin, v_turno, v_previos
  FROM public.rondas_libres rl
  WHERE rl.id = p_ronda_id;

  IF NOT FOUND THEN
    RETURN 'ajeno';  -- falla cerrado (las RPC ya verificaron que existe)
  END IF;
  IF v_admin_mode IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = p_ronda_id) THEN
    RETURN 'libre';
  END IF;
  IF v_uid IS NULL THEN
    RETURN 'ajeno';
  END IF;
  -- IS NOT DISTINCT FROM y no `=`: con admin_user_id NULL, `=` daría NULL.
  IF v_admin IS NOT DISTINCT FROM v_uid THEN
    IF p_turno IS NULL OR p_turno IS NOT DISTINCT FROM v_turno THEN
      RETURN 'anotador';
    END IF;
    RETURN 'tarde';
  END IF;
  IF v_uid = ANY (v_previos) THEN
    RETURN 'tarde';
  END IF;
  RETURN 'ajeno';
END;
$function$;
CREATE OR REPLACE FUNCTION public.exec_sql(query text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE result json;
BEGIN
  SET LOCAL transaction_read_only = on;
  BEGIN
    EXECUTE 'SELECT json_agg(row_to_json(exec_sql_fila)) FROM (' || regexp_replace(query, '[\s;]+$', '')
      || E'\n) exec_sql_fila' INTO result;
    RETURN COALESCE(result, '[]'::json);
  EXCEPTION WHEN OTHERS THEN
    RETURN json_build_object('error', SQLERRM);
  END;
END; $function$;
CREATE OR REPLACE FUNCTION public.finalizar_ronda_libre(p_codigo text, p_sello_tardios timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes int;
  v_completa boolean;
  v_escritura text;
  v_sello timestamptz;
BEGIN
  SELECT id, estado, es_demo, COALESCE(holes, 18), tardios_usados_at
    INTO v_id, v_estado, v_es_demo, v_holes, v_sello
  FROM public.rondas_libres
  WHERE codigo = p_codigo
  FOR UPDATE;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado <> 'en_curso' THEN
    RETURN false;
  END IF;

  -- Tarjeta de torneo con anotador: la cierra solo su anotador vigente (20261201100000). Sin turno: el cliente no lo
  -- manda al cerrar, y un anotador desactivado ('tarde') tampoco cierra. service_role (cierre del torneo, admin) salta la compuerta,
  -- no la regla de ronda completa de más abajo.
  v_escritura := CASE WHEN COALESCE(auth.role(), '') = 'service_role' THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_id, NULL) END;
  -- Sin sesión no es «otro anotador»: el vigente que perdió la sesión debe ver «inicia sesión», no un rechazo firme.
  IF v_escritura = 'ajeno' AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF v_escritura IN ('ajeno', 'tarde') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  -- El organizador usó golpes que llegaron tarde después de lo que esta pantalla pintó (20261207100000): cerrar
  -- mandaría su tarjeta vieja al historial. Se rechaza con su código; el cliente repinta y avisa. Sin sello (NULL)
  -- no se mira: los cierres que no lo mandan (individual, service_role, pruebas) siguen igual. '-infinity' = pintó
  -- sin sello. Bajo el FOR UPDATE de la ronda: el resolver (FOR NO KEY UPDATE) ya confirmó o espera a este cierre.
  IF p_sello_tardios IS NOT NULL AND v_sello IS NOT NULL AND v_sello > p_sello_tardios THEN
    RAISE EXCEPTION 'TARDIOS_USADOS' USING ERRCODE = 'P0005', DETAIL = 'tardios_usados';
  END IF;

  IF v_escritura = 'libre' AND NOT public.puede_anotar_ronda(v_id) THEN
    -- Sin autoría sobre la ronda: solo se acepta cerrar una ronda completa (regla de ronda_libre_tarjeta_completa,
    -- espejo de `tarjetaCompleta` en src/lib/ronda/helpers.ts).
    SELECT bool_and(public.ronda_libre_tarjeta_completa(j.scores, v_holes)) INTO v_completa
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id = v_id;

    IF NOT COALESCE(v_completa, false) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;
  END IF;

  -- Un equipo de club de una ronda neto sin su hándicap: el resultado neto no existe todavía.
  IF public.ronda_libre_falta_handicap_de_club(v_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'falta_handicap_equipo';
  END IF;

  UPDATE public.rondas_libres
  SET estado = 'finalizada'
  WHERE id = v_id AND estado = 'en_curso';

  RETURN FOUND;
END;
$function$;
CREATE OR REPLACE FUNCTION public.golpes_tardios_del_torneo(p_tournament_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_organizador uuid;
  v_filas jsonb;
  v_tarjetas jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  SELECT t.organizer_id INTO v_organizador FROM public.tournaments t WHERE t.id = p_tournament_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TORNEO_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF NOT public.has_tournament_permission(p_tournament_id, 'play.run') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;
  -- Respaldo de la guarda: una tarjeta que también cuelga de un grupo de otro organizador no se muestra a nadie.
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournament_groups otro ON otro.ronda_libre_id = g.ronda_libre_id
             INNER JOIN public.tournaments t ON t.id = otro.tournament_id
             WHERE g.tournament_id = p_tournament_id AND g.ronda_libre_id IS NOT NULL
               AND NOT public.has_tournament_permission(t.id, 'play.run')) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', gt.id,
           'grupo_id', g.id,
           'grupo_nombre', g.name,
           'ronda_id', gt.ronda_id,
           'codigo', rl.codigo,
           'ronda_estado', rl.estado,
           'jugador_id', gt.jugador_id,
           'equipo_id', gt.equipo_id,
           'nombre', COALESCE(j.nombre, e.nombre),
           'hoyo', gt.hoyo,
           'golpes', gt.golpes,
           'golpes_actuales', COALESCE(j.scores, e.scores) -> gt.hoyo::text,
           'de_user_id', gt.de_user_id,
           'de_nombre', p.name,
           'llego_at', gt.llego_at
         ) ORDER BY g.sort_order, g.name, gt.ronda_id, gt.de_user_id, gt.hoyo, COALESCE(j.nombre, e.nombre)), '[]'::jsonb)
    INTO v_filas
  FROM public.ronda_libre_golpes_tardios gt
  INNER JOIN public.tournament_groups g ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id
  INNER JOIN public.rondas_libres rl ON rl.id = gt.ronda_id
  LEFT JOIN public.ronda_libre_jugadores j ON j.id = gt.jugador_id
  LEFT JOIN public.ronda_equipos e ON e.id = gt.equipo_id
  LEFT JOIN public.profiles p ON p.id = gt.de_user_id;

  SELECT COALESCE(jsonb_agg(c.tarjeta ORDER BY c.ronda_id, c.tipo, c.creado, c.id), '[]'::jsonb)
    INTO v_tarjetas
  FROM (
    SELECT j.ronda_id, 'jugador' AS tipo, j.created_at AS creado, j.id,
           jsonb_build_object('ronda_id', j.ronda_id, 'tipo', 'jugador', 'id', j.id, 'nombre', j.nombre,
                              'scores', COALESCE(j.scores, '{}'::jsonb)) AS tarjeta
    FROM public.ronda_libre_jugadores j
    WHERE j.ronda_id IN (SELECT gt.ronda_id FROM public.ronda_libre_golpes_tardios gt
                         INNER JOIN public.tournament_groups g
                           ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id)
    UNION ALL
    SELECT e.ronda_id, 'equipo', e.created_at, e.id,
           jsonb_build_object('ronda_id', e.ronda_id, 'tipo', 'equipo', 'id', e.id, 'nombre', e.nombre,
                              'scores', COALESCE(e.scores, '{}'::jsonb))
    FROM public.ronda_equipos e
    WHERE e.ronda_id IN (SELECT gt.ronda_id FROM public.ronda_libre_golpes_tardios gt
                         INNER JOIN public.tournament_groups g
                           ON g.ronda_libre_id = gt.ronda_id AND g.tournament_id = p_tournament_id)
  ) c;

  RETURN jsonb_build_object('filas', v_filas, 'tarjetas', v_tarjetas);
END;
$function$;
CREATE OR REPLACE FUNCTION public.grupos_fijos_guard_grupo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF NOT COALESCE(public.torneo_con_grupos_fijos(OLD.tournament_id), false) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.ronda_libre_id IS NOT NULL
       OR EXISTS (SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = OLD.id) THEN
      RAISE EXCEPTION 'El torneo ya empezó: los grupos quedan fijos'
        USING ERRCODE = 'P0001', HINT = 'grupos_fijos';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.ronda_libre_id IS DISTINCT FROM OLD.ronda_libre_id
     OR NEW.tournament_id IS DISTINCT FROM OLD.tournament_id THEN
    RAISE EXCEPTION 'El torneo ya empezó: los grupos quedan fijos'
      USING ERRCODE = 'P0001', HINT = 'grupos_fijos';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.grupos_fijos_guard_inscrito()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND COALESCE(public.torneo_con_grupos_fijos(OLD.tournament_id), false) THEN
    RAISE EXCEPTION 'El torneo ya empezó: retira al jugador con WD'
      USING ERRCODE = 'P0001', HINT = 'grupos_fijos';
  END IF;
  RETURN OLD;
END;
$function$;
CREATE OR REPLACE FUNCTION public.grupos_fijos_guard_jugadores_de_grupo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_fijo boolean := false;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT public.torneo_con_grupos_fijos(g.tournament_id) INTO v_fijo
      FROM public.tournament_groups g WHERE g.id = OLD.group_id;
  END IF;
  IF NOT COALESCE(v_fijo, false) AND TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT public.torneo_con_grupos_fijos(g.tournament_id) INTO v_fijo
      FROM public.tournament_groups g WHERE g.id = NEW.group_id;
  END IF;

  IF COALESCE(v_fijo, false) THEN
    RAISE EXCEPTION 'El torneo ya empezó: los grupos quedan fijos'
      USING ERRCODE = 'P0001', HINT = 'grupos_fijos';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$function$;
CREATE OR REPLACE FUNCTION public.guard_tournament_drafts_owner_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_privilegiado boolean := COALESCE(auth.role(), '') = 'service_role' OR session_user <> 'authenticator';
BEGIN
  IF NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN
    RETURN NEW;
  END IF;

  IF NOT v_privilegiado THEN
    IF v_uid IS NULL OR v_uid IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'FORBIDDEN: solo el dueño del borrador puede transferirlo' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.tournament_draft_collaborators
      WHERE draft_id = NEW.id AND user_id = NEW.owner_id
    ) THEN
      RAISE EXCEPTION 'el nuevo dueño debe ser colaborador del borrador' USING ERRCODE = '23514';
    END IF;
  END IF;

  UPDATE public.tournament_draft_collaborators
     SET role = 'collaborator'
   WHERE draft_id = NEW.id AND user_id = OLD.owner_id;

  INSERT INTO public.tournament_draft_collaborators (draft_id, user_id, role, added_by)
  VALUES (NEW.id, NEW.owner_id, 'owner', OLD.owner_id)
  ON CONFLICT (draft_id, user_id) DO UPDATE SET role = 'owner';

  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.guardar_hole_score(p_fila jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_round_id uuid := (p_fila->>'round_id')::uuid;
  v_hole integer := (p_fila->>'hole_number')::integer;
  v_id uuid;
BEGIN
  IF v_round_id IS NULL OR v_hole IS NULL THEN
    RAISE EXCEPTION 'HOLE_SCORE_SIN_CLAVE' USING ERRCODE = '22023';
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.hole_scores_orden AS o (round_id, hole_number, dispositivo, seq)
    VALUES (v_round_id, v_hole, p_dispositivo, p_seq)
    ON CONFLICT (round_id, hole_number, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó este hoyo con una secuencia igual o más nueva: este guardado no la pisa.
    IF NOT FOUND THEN
      SELECT hs.id INTO v_id FROM public.hole_scores hs WHERE hs.round_id = v_round_id AND hs.hole_number = v_hole;
      RETURN jsonb_build_object('aplicado', false, 'id', v_id);
    END IF;
  END IF;

  INSERT INTO public.hole_scores AS hs
    (round_id, hole_number, gross_score, source, status, net_score, points, par, putts, fairway_hit, gir)
  VALUES (
    v_round_id,
    v_hole,
    (p_fila->>'gross_score')::integer,
    COALESCE(p_fila->>'source', 'manual_player'),
    COALESCE(p_fila->>'status', 'pending'),
    (p_fila->>'net_score')::integer,
    -- Ausente en un INSERT = el default de la columna, como el upsert de PostgREST.
    CASE WHEN p_fila ? 'points' THEN (p_fila->>'points')::integer ELSE 0 END,
    (p_fila->>'par')::integer,
    (p_fila->>'putts')::integer,
    (p_fila->>'fairway_hit')::boolean,
    (p_fila->>'gir')::boolean
  )
  ON CONFLICT (round_id, hole_number) DO UPDATE SET
    gross_score = CASE WHEN p_fila ? 'gross_score' THEN EXCLUDED.gross_score ELSE hs.gross_score END,
    source      = CASE WHEN p_fila ? 'source'      THEN EXCLUDED.source      ELSE hs.source END,
    status      = CASE WHEN p_fila ? 'status'      THEN EXCLUDED.status      ELSE hs.status END,
    net_score   = CASE WHEN p_fila ? 'net_score'   THEN EXCLUDED.net_score   ELSE hs.net_score END,
    points      = CASE WHEN p_fila ? 'points'      THEN EXCLUDED.points      ELSE hs.points END,
    par         = CASE WHEN p_fila ? 'par'         THEN EXCLUDED.par         ELSE hs.par END,
    putts       = CASE WHEN p_fila ? 'putts'       THEN EXCLUDED.putts       ELSE hs.putts END,
    fairway_hit = CASE WHEN p_fila ? 'fairway_hit' THEN EXCLUDED.fairway_hit ELSE hs.fairway_hit END,
    gir         = CASE WHEN p_fila ? 'gir'         THEN EXCLUDED.gir         ELSE hs.gir END
  RETURNING hs.id INTO v_id;

  RETURN jsonb_build_object('aplicado', true, 'id', v_id);
END;
$function$;
CREATE OR REPLACE FUNCTION public.guardar_tarjeta_ronda_libre(p_fila jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_fila public.historical_rounds;
  v_jugador_texto text;
  v_jugador_id uuid;
  v_ronda_id uuid;
  v_dueno uuid;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR p_fila IS NULL OR jsonb_typeof(p_fila) <> 'object' THEN
    RAISE EXCEPTION 'TARJETA_FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  v_fila := jsonb_populate_record(NULL::public.historical_rounds, p_fila);
  IF v_fila.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'TARJETA_FORBIDDEN' USING ERRCODE = '42501', DETAIL = 'historial ajeno';
  END IF;

  v_jugador_texto := p_fila -> 'metadata' ->> 'ronda_libre_jugador_id';
  IF v_jugador_texto IS NULL
     OR v_jugador_texto !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'TARJETA_INVALIDA' USING ERRCODE = '22023', DETAIL = 'sin ronda_libre_jugador_id';
  END IF;
  v_jugador_id := v_jugador_texto::uuid;

  -- La ronda del jugador, sin bloquear: solo para saber cuál bloquear.
  SELECT j.ronda_id INTO v_ronda_id FROM public.ronda_libre_jugadores j WHERE j.id = v_jugador_id;
  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Primero la ronda (FOR SHARE), en su propia sentencia: el mismo orden que upsert_ronda_libre_scores, el cierre y
  -- el descarte. Si un descarte la borró mientras esperábamos, no vuelve ninguna fila.
  PERFORM 1 FROM public.rondas_libres r WHERE r.id = v_ronda_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Con la ronda tomada, el jugador sigue en ella y es de quien guarda.
  SELECT j.user_id INTO v_dueno FROM public.ronda_libre_jugadores j
  WHERE j.id = v_jugador_id AND j.ronda_id = v_ronda_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_dueno IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'TARJETA_FORBIDDEN' USING ERRCODE = '42501', DETAIL = 'tarjeta ajena';
  END IF;

  INSERT INTO public.historical_rounds (
    user_id, course_name, course_id, played_at, total_gross, adjusted_gross, scores, par_per_hole, metadata,
    holes_played, tee_color, privacy, slope_rating, course_rating, diferencial, formato_juego, modo_juego,
    match_result, team_name
  ) VALUES (
    v_fila.user_id, v_fila.course_name, v_fila.course_id, v_fila.played_at, v_fila.total_gross, v_fila.adjusted_gross,
    v_fila.scores, v_fila.par_per_hole,
    -- El id del jugador en forma canónica (minúsculas): el índice único compara texto; 'E3…' y 'e3…' no chocarían.
    jsonb_set(v_fila.metadata, '{ronda_libre_jugador_id}', to_jsonb(v_jugador_id::text)),
    v_fila.holes_played, v_fila.tee_color,
    coalesce(v_fila.privacy, 'private'), v_fila.slope_rating, v_fila.course_rating, v_fila.diferencial,
    coalesce(v_fila.formato_juego, 'stroke_play'), coalesce(v_fila.modo_juego, 'gross'),
    v_fila.match_result, v_fila.team_name
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, name, role, indice)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    'player',
    public.indice_de_metadata(NEW.raw_user_meta_data)
  );
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.has_tournament_permission(p_tournament_id uuid, p_permission public.tournament_permission)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.tournament_access_of(p_tournament_id, auth.uid()) a WHERE p_permission = ANY (a.permissions)
  );
$function$;
CREATE OR REPLACE FUNCTION public.huella_de_la_tarjeta(p_ronda_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.md5(
           COALESCE((SELECT jsonb_build_array(r.id, r.course_id, r.si_course_id, r.recorridos, r.tees, r.holes, r.hoyo_inicio,
                                              r.hcp_pct, r.formato_juego, r.modo_juego, r.estado)::text
                       FROM public.rondas_libres r WHERE r.id = p_ronda_id), '')
           || '|' ||
           COALESCE((SELECT jsonb_agg(jsonb_build_array(j.id, j.user_id, j.handicap, j.handicap_de_inscripcion, j.tees, j.scores)
                                       ORDER BY j.id)::text
                       FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id), ''));
$function$;
CREATE OR REPLACE FUNCTION public.indice_de_metadata(meta jsonb)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN (meta ->> 'indice') ~ '^-?[0-9]{1,3}(\.[0-9]+)?$' THEN
      CASE WHEN (meta ->> 'indice')::numeric BETWEEN -10 AND 54
           THEN pg_catalog.round((meta ->> 'indice')::numeric, 1) END
  END;
$function$;
CREATE OR REPLACE FUNCTION public.is_draft_collaborator(p_draft_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1
    from public.tournament_draft_collaborators
    where draft_id = p_draft_id and user_id = p_user_id
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_ronda_manager(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.rondas_libres r WHERE r.id = p_ronda_id AND r.creador_id = auth.uid())
    OR (
      EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = p_ronda_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.tournament_groups g
        WHERE g.ronda_libre_id = p_ronda_id
          AND NOT public.has_tournament_permission(g.tournament_id, 'play.run')
      )
    )
  );
$function$;
CREATE OR REPLACE FUNCTION public.liberar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_creador uuid;
  v_equipo_id uuid;
  v_anotador uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  SELECT rl.id, rl.estado, rl.es_demo, rl.creador_id
    INTO v_ronda_id, v_estado, v_es_demo, v_creador
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.anotador_user_id
      INTO v_equipo_id, v_anotador
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador NULL, `=` daría NULL y el IF no cortaría.
  IF NOT (public.is_ronda_manager(v_ronda_id) OR v_anotador IS NOT DISTINCT FROM v_uid) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  -- anotador_nombre lo borra el trigger.
  UPDATE public.ronda_equipos SET anotador_user_id = NULL WHERE id = v_equipo_id AND anotador_user_id IS NOT NULL;

  RETURN jsonb_build_object('estado', 'ok');
END;
$function$;
CREATE OR REPLACE FUNCTION public.log_role_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    BEGIN
      IF OLD.role IS DISTINCT FROM NEW.role THEN
        INSERT INTO analytics_events (event_type, user_id, event_data)
        VALUES ('role_changed', NEW.id, json_build_object(
          'old_role', OLD.role,
          'new_role', NEW.role,
          'changed_at', NOW()
        )::jsonb);
      END IF;
      RETURN NEW;
    END;
    $function$;
CREATE OR REPLACE FUNCTION public.marcar_drive_equipo(p_equipo_id uuid, p_codigo text, p_hoyo integer, p_jugador smallint, p_turno integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_holes integer;
  v_equipo_id uuid;
  v_drive_jugadores text[];
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_drives jsonb;
  v_escritura text;
BEGIN
  -- Lock, existencia y estados: los de upsert_ronda_equipos_scores (ronda FOR SHARE, después el equipo FOR UPDATE).
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.holes
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_holes
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.drive_jugadores, re.anotador_user_id, re.handicap_origen
      INTO v_equipo_id, v_drive_jugadores, v_anotador, v_origen
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Tarjeta de torneo con anotador (20261201100000): un drive tardío no se captura, se rechaza.
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;
  IF v_escritura IN ('ajeno', 'tarde') THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'libre' THEN
    -- Autorización: el mismo predicado de upsert_ronda_equipos_scores (20261123200000), copiado tal cual.
    IF NOT (
      v_is_service
      OR (auth.uid() IS NOT NULL AND (
        public.puede_anotar_ronda(v_ronda_id)
        OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM auth.uid())
      ))
    ) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;

    IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
       AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
    END IF;
  END IF;

  -- El valor (después del permiso: a quien no puede escribir no se le cuenta cómo es el equipo).
  IF v_drive_jugadores IS NULL THEN
    RAISE EXCEPTION 'INVALID_DELTA: el equipo no anota drives' USING ERRCODE = 'P0004';
  END IF;
  IF p_hoyo IS NULL OR p_hoyo < 1 OR p_hoyo > GREATEST(v_holes, 18) THEN
    RAISE EXCEPTION 'INVALID_DELTA: hoyo % fuera de la ronda', p_hoyo USING ERRCODE = 'P0004';
  END IF;
  IF p_jugador IS NOT NULL AND (p_jugador < 0 OR p_jugador >= cardinality(v_drive_jugadores)) THEN
    RAISE EXCEPTION 'INVALID_DELTA: jugador % fuera del equipo', p_jugador USING ERRCODE = 'P0004';
  END IF;

  UPDATE public.ronda_equipos
  SET drives = CASE
    WHEN p_jugador IS NULL THEN drives - p_hoyo::text
    ELSE drives || jsonb_build_object(p_hoyo::text, p_jugador)
  END
  WHERE id = p_equipo_id
  RETURNING drives INTO v_new_drives;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_drives;
END;
$function$;
CREATE OR REPLACE FUNCTION public.marcar_puntito_ronda_libre(p_codigo text, p_jugador_id uuid, p_hoyo integer, p_puntito_id text, p_marcar boolean, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_reglas jsonb;
  v_holes integer;
  v_tipo text;
BEGIN
  IF p_hoyo IS NULL OR p_puntito_id IS NULL OR p_marcar IS NULL THEN
    RAISE EXCEPTION 'MARCA_INVALIDA' USING ERRCODE = '22023';
  END IF;

  SELECT t.ronda_id, t.reglas, t.holes INTO v_ronda_id, v_reglas, v_holes
  FROM public.timba_ronda_para_escribir(p_codigo, p_jugador_id) t;

  -- Hoyo de la ronda: una ronda de 9 que sale del 10 juega 10..18.
  IF p_hoyo < 1 OR p_hoyo > GREATEST(v_holes, 18) THEN
    RAISE EXCEPTION 'MARCA_INVALIDA' USING ERRCODE = '22023', DETAIL = 'hoyo fuera de la ronda';
  END IF;

  -- El tipo sale de las reglas guardadas, nunca del cliente. El birdie no se marca: sale de los golpes.
  SELECT p->>'tipo' INTO v_tipo
  FROM jsonb_array_elements(COALESCE(v_reglas->'config'->'puntitos', '[]'::jsonb)) p
  WHERE p->>'id' = p_puntito_id
  LIMIT 1;
  IF v_tipo IS NULL OR v_tipo = 'birdie' THEN
    RAISE EXCEPTION 'MARCA_INVALIDA' USING ERRCODE = '22023', DETAIL = 'punto especial inexistente o automático';
  END IF;

  -- Serializa las marcas del mismo punto en el mismo hoyo: dos teléfonos asignando el greenie a la vez
  -- borrarían "nada" los dos e insertarían dos greenies.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_ronda_id::text || ':' || p_hoyo || ':' || p_puntito_id, 0));

  -- Greenie: uno por hoyo, así que la clave es del hoyo y no del jugador.
  IF NOT public.timba_registrar_secuencia(
    v_ronda_id,
    CASE WHEN v_tipo = 'greenie' THEN 'p:' || p_hoyo || ':' || p_puntito_id
         ELSE 'p:' || p_hoyo || ':' || p_puntito_id || ':' || p_jugador_id END,
    p_seq, p_dispositivo
  ) THEN
    RETURN jsonb_build_object('aplicada', false);
  END IF;

  IF v_tipo = 'greenie' THEN
    -- Asignar reemplaza y quitar borra todos: la marca anterior nunca revive.
    DELETE FROM public.ronda_libre_puntitos
    WHERE ronda_id = v_ronda_id AND hoyo = p_hoyo AND puntito_id = p_puntito_id;
    IF p_marcar THEN
      INSERT INTO public.ronda_libre_puntitos (ronda_id, jugador_id, hoyo, puntito_id)
      VALUES (v_ronda_id, p_jugador_id, p_hoyo, p_puntito_id);
    END IF;
  ELSIF p_marcar THEN
    INSERT INTO public.ronda_libre_puntitos (ronda_id, jugador_id, hoyo, puntito_id)
    VALUES (v_ronda_id, p_jugador_id, p_hoyo, p_puntito_id)
    ON CONFLICT (ronda_id, jugador_id, hoyo, puntito_id) DO NOTHING;
  ELSE
    DELETE FROM public.ronda_libre_puntitos
    WHERE ronda_id = v_ronda_id AND jugador_id = p_jugador_id AND hoyo = p_hoyo AND puntito_id = p_puntito_id;
  END IF;

  RETURN jsonb_build_object('aplicada', true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.marcar_retiro_ronda_libre(p_codigo text, p_jugador_id uuid, p_desde_hoyo integer, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_reglas jsonb;
  v_holes integer;
BEGIN
  SELECT t.ronda_id, t.reglas, t.holes INTO v_ronda_id, v_reglas, v_holes
  FROM public.timba_ronda_para_escribir(p_codigo, p_jugador_id) t;

  IF p_desde_hoyo IS NOT NULL AND (p_desde_hoyo < 1 OR p_desde_hoyo > GREATEST(v_holes, 18)) THEN
    RAISE EXCEPTION 'RETIRO_INVALIDO' USING ERRCODE = '22023', DETAIL = 'hoyo fuera de la ronda';
  END IF;

  IF NOT public.timba_registrar_secuencia(v_ronda_id, 'r:' || p_jugador_id, p_seq, p_dispositivo) THEN
    RETURN jsonb_build_object('aplicada', false);
  END IF;

  IF p_desde_hoyo IS NULL THEN
    DELETE FROM public.ronda_libre_retiros WHERE jugador_id = p_jugador_id;
  ELSE
    INSERT INTO public.ronda_libre_retiros (jugador_id, ronda_id, desde_hoyo)
    VALUES (p_jugador_id, v_ronda_id, p_desde_hoyo)
    ON CONFLICT (jugador_id) DO UPDATE SET desde_hoyo = EXCLUDED.desde_hoyo, created_at = clock_timestamp();
  END IF;

  RETURN jsonb_build_object('aplicada', true);
END;
$function$;
CREATE OR REPLACE FUNCTION public.merge_ronda_player_scores(p_jugador_id uuid, p_scores jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_merged jsonb;
BEGIN
  IF p_scores IS NULL OR jsonb_typeof(p_scores) <> 'object' THEN
    RAISE EXCEPTION 'p_scores debe ser un objeto JSONB no nulo';
  END IF;

  UPDATE ronda_libre_jugadores
  SET scores = COALESCE(scores, '{}'::jsonb) || p_scores
  WHERE id = p_jugador_id
  RETURNING scores INTO v_merged;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'jugador no encontrado o sin permiso (RLS)'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN v_merged;
END;
$function$;
CREATE OR REPLACE FUNCTION public.notify_cerebro_weights_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  PERFORM pg_notify('cerebro_weights_updated', json_build_object(
    'parameter_type', NEW.parameter_type,
    'parameter_key', NEW.parameter_key,
    'updated_at', NEW.updated_at
  )::text);
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.protect_last_admin()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
    DECLARE admin_count INTEGER;
    BEGIN
      IF OLD.role = 'admin' AND NEW.role != 'admin' THEN
        SELECT COUNT(*) INTO admin_count FROM profiles WHERE role = 'admin' AND id != OLD.id;
        IF admin_count = 0 THEN
          RAISE EXCEPTION 'No se puede quitar el ultimo admin del sistema';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $function$;
CREATE OR REPLACE FUNCTION public.puede_anotar_ronda(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    -- el marcador designado (admin_mode: admin_user_id anota por todos), un jugador de la ronda o quien la gestiona
    -- (creador o play.run en su torneo); este último, el más caro, al final: corre en cada golpe
    EXISTS (SELECT 1 FROM public.rondas_libres r
            WHERE r.id = p_ronda_id AND r.admin_user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
               WHERE j.ronda_id = p_ronda_id AND j.user_id = auth.uid())
    OR public.is_ronda_manager(p_ronda_id)
  );
$function$;
CREATE OR REPLACE FUNCTION public.rate_limit_hit(p_key text, p_max integer, p_window_ms integer)
 RETURNS TABLE(permitido boolean, restantes integer, reinicia_en timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
  v_reset timestamptz;
BEGIN
  IF p_key IS NULL OR p_key = '' OR p_max IS NULL OR p_max < 1 OR p_window_ms IS NULL OR p_window_ms < 1 THEN
    RAISE EXCEPTION 'rate_limit_hit: parámetros inválidos' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.rate_limit_hits AS r (key, count, reset_at)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_ms / 1000.0))
  ON CONFLICT (key) DO UPDATE SET
    count    = CASE WHEN r.reset_at <= now() THEN 1 ELSE r.count + 1 END,
    reset_at = CASE WHEN r.reset_at <= now() THEN EXCLUDED.reset_at ELSE r.reset_at END
  RETURNING r.count, r.reset_at INTO v_count, v_reset;

  -- Limpieza oportunista de ventanas vencidas hace más de un día (índice por reset_at): la tabla no
  -- crece sin techo y no hace falta un cron aparte. ~1 de cada 100 llamadas.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_hits WHERE reset_at < now() - interval '1 day';
  END IF;

  RETURN QUERY SELECT v_count <= p_max, greatest(0, p_max - v_count), v_reset;
END;
$function$;
CREATE OR REPLACE FUNCTION public.reabrir_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- FOR UPDATE como terminar: un reabrir y el «terminar» del último equipo no se cruzan.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id
      INTO v_equipo_id, v_origen, v_anotador
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  IF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND public.is_ronda_manager(v_ronda_id))
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.ronda_equipos SET terminado_at = NULL WHERE id = v_equipo_id AND terminado_at IS NOT NULL;

  RETURN jsonb_build_object('estado', 'ok');
END;
$function$;
CREATE OR REPLACE FUNCTION public.reclamar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_anotador_nombre text;
  v_otro uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- Primero la ronda (FOR SHARE), después el equipo (FOR UPDATE), en dos sentencias.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.anotador_nombre
      INTO v_equipo_id, v_origen, v_anotador, v_anotador_nombre
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;

  IF v_anotador IS NOT DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('estado', 'ok');
  END IF;
  IF v_anotador IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'tomado', 'anotador_nombre', v_anotador_nombre);
  END IF;

  SELECT re.id INTO v_otro
  FROM public.ronda_equipos re
  WHERE re.ronda_id = v_ronda_id AND re.anotador_user_id = v_uid
  LIMIT 1;
  IF v_otro IS NOT NULL THEN
    RETURN jsonb_build_object('estado', 'ya_tienes_equipo', 'equipo_id', v_otro);
  END IF;

  BEGIN
    -- anotador_nombre lo pone el trigger desde profiles.name.
    UPDATE public.ronda_equipos SET anotador_user_id = v_uid WHERE id = v_equipo_id;
  EXCEPTION WHEN unique_violation THEN
    -- Otro reclamo de la misma cuenta, sobre otro equipo, confirmó entre la lectura de arriba y este UPDATE.
    SELECT re.id INTO v_otro
    FROM public.ronda_equipos re
    WHERE re.ronda_id = v_ronda_id AND re.anotador_user_id = v_uid
    LIMIT 1;
    RETURN jsonb_build_object('estado', 'ya_tienes_equipo', 'equipo_id', v_otro);
  END;

  RETURN jsonb_build_object('estado', 'ok');
END;
$function$;
CREATE OR REPLACE FUNCTION public.remove_tournament_member(p_tournament_id uuid, p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_torneos uuid[] := public.tournament_member_scope(p_tournament_id);
BEGIN
  IF EXISTS (SELECT 1 FROM public.tournaments t WHERE t.id = ANY (v_torneos) AND t.organizer_id = p_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'es_el_dueno';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_members m
    INNER JOIN public.tournament_roles actual ON actual.role = m.role
    LEFT JOIN public.tournament_access_of(m.tournament_id, v_uid) mio ON true
    WHERE m.tournament_id = ANY (v_torneos) AND m.user_id = p_user_id
      AND (mio.permissions IS NULL OR NOT actual.permissions <@ mio.permissions)
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'rol_superior';
  END IF;

  DELETE FROM public.tournament_members m WHERE m.tournament_id = ANY (v_torneos) AND m.user_id = p_user_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.resolve_and_link_course(p_course_name text, p_par_per_hole jsonb DEFAULT NULL::jsonb, p_similarity_threshold real DEFAULT 0.8, p_genero text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_canon text;          -- forma ordenada (primario)
  v_canon_sorted text;   -- forma alfabética (fallback)
  v_gender text;   -- 'V' | 'D' | NULL
  v_exact_order boolean := false;  -- true sólo si el match vino de A0 (orden exacto)
  v_match_id uuid;
  v_match_score real;
  v_holes_count int;
  v_par_total int;
  v_new_course_id uuid;
  v_created boolean := false;
  v_populated boolean := false;
  v_invalid_count int;
BEGIN
  IF p_course_name IS NULL
     OR trim(p_course_name) = ''
     OR lower(trim(p_course_name)) = 'cancha desconocida' THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', null);
  END IF;

  -- Degradación OCR: pares no-enteros ("4.0", "null", "") → ignorar pares (match-only).
  IF p_par_per_hole IS NOT NULL THEN
    SELECT COUNT(*) INTO v_invalid_count
    FROM jsonb_each_text(p_par_per_hole) AS j(k, val)
    WHERE val IS NULL OR val !~ '^\d+$';
    IF v_invalid_count > 0 THEN
      p_par_per_hole := NULL;
    END IF;
  END IF;

  -- Género del jugador → norma del catálogo (V/D). Acepta M/F, masculino/femenino, V/D.
  v_gender := CASE upper(coalesce(p_genero, ''))
    WHEN 'M' THEN 'V' WHEN 'MASCULINO' THEN 'V' WHEN 'V' THEN 'V'
    WHEN 'F' THEN 'D' WHEN 'FEMENINO' THEN 'D' WHEN 'D' THEN 'D'
    ELSE NULL END;
  -- Sin género del jugador: el marcador del nombre externo, la misma palabra que reconoce courseGenderMarker
  -- (src/golf/courses/course-name.ts). Misma prioridad que findBestCourseMatch: jugador > marcador > VARONES.
  IF v_gender IS NULL THEN
    v_gender := CASE WHEN p_course_name ~* '\mdamas\M' THEN 'D'
                     WHEN p_course_name ~* '\m(varones|caballeros)\M' THEN 'V' END;
  END IF;

  v_canon := course_name_canonical_ordered(p_course_name);
  v_canon_sorted := course_name_canonical(p_course_name);
  IF v_canon = '' THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', null);
  END IF;

  -- (A0) Match primario: igualdad canónica ORDENADA (respeta orden del loop),
  --      preferir género → oficial → verificada → estable.
  SELECT id, 1.0 INTO v_match_id, v_match_score
  FROM courses
  WHERE course_name_canonical_ordered(nombre) = v_canon
  ORDER BY
    (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
    (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
    (fuente = 'fedegolf') DESC,
    (datos_verificados IS TRUE) DESC,
    (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
    id
  LIMIT 1;
  IF v_match_id IS NOT NULL THEN v_exact_order := true; END IF;

  -- (A1) Fallback insensible al orden: igualdad canónica ALFABÉTICA. Cubre
  --      convención de nombre distinta cuando el orden exacto no está en catálogo.
  IF v_match_id IS NULL THEN
    SELECT id, 0.95 INTO v_match_id, v_match_score
    FROM courses
    WHERE course_name_canonical(nombre) = v_canon_sorted
    ORDER BY
      (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
      (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
      (fuente = 'fedegolf') DESC,
      (datos_verificados IS TRUE) DESC,
      (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
      id
    LIMIT 1;
  END IF;

  -- (B) Fallback typos: similitud trigram sobre la forma alfabética.
  IF v_match_id IS NULL THEN
    SELECT id, similarity(course_name_canonical(nombre), v_canon_sorted)
    INTO v_match_id, v_match_score
    FROM courses
    WHERE similarity(course_name_canonical(nombre), v_canon_sorted) >= p_similarity_threshold
    ORDER BY
      similarity(course_name_canonical(nombre), v_canon_sorted) DESC,
      (v_gender IS NOT NULL AND genero_norm = v_gender) DESC,
      (v_gender IS NULL AND genero_norm = 'D') ASC,  -- sin género: VARONES antes que DAMAS (LB-21)
      (fuente = 'fedegolf') DESC,
      (genero_norm = 'V') DESC,  -- sin género del jugador o empate V/D: VARONES (LB-21)
      id
    LIMIT 1;
  END IF;

  -- Hay match → poblar pares si la ficha estaba vacía, y devolver.
  IF v_match_id IS NOT NULL THEN
    -- Redirigir a la ficha canónica si existe (dedup).
    v_match_id := COALESCE((SELECT canonical_course_id FROM courses WHERE id = v_match_id), v_match_id);

    -- La redirección apunta a la VARONES (FedeGolf manda, LB-21). Jugadora con DAMAS del mismo recorrido → su DAMAS.
    IF v_gender = 'D' THEN
      v_match_id := COALESCE((
        SELECT d.id
        FROM courses v
        JOIN courses d ON d.nombre_canonico = v.nombre_canonico
                      AND d.fedegolf_club_id IS NOT DISTINCT FROM v.fedegolf_club_id
                      AND d.genero_norm = 'D'
                      AND d.canonical_course_id IS NULL
                      AND d.activa IS NOT FALSE
        WHERE v.id = v_match_id AND v.genero_norm = 'V'
        ORDER BY d.id
        LIMIT 1), v_match_id);
    END IF;

    -- Poblar pares SÓLO en match de orden exacto (A0): un match alfabético (A1,
    -- orden de loop distinto) o trigram (B) tiene pares hoyo-a-hoyo que NO alinean
    -- con la ficha destino → poblar metería el back-9 equivocado (bug I1).
    IF v_exact_order AND p_par_per_hole IS NOT NULL THEN
      SELECT COUNT(*) INTO v_holes_count FROM course_holes WHERE course_id = v_match_id;
      IF v_holes_count = 0 THEN
        INSERT INTO course_holes (course_id, numero, par)
        SELECT v_match_id, (k::int), (val::int)
        FROM jsonb_each_text(p_par_per_hole) AS j(k, val);
        v_populated := true;
        UPDATE courses
          SET par_total = (SELECT SUM(par) FROM course_holes WHERE course_id = v_match_id)
          WHERE id = v_match_id;
      END IF;
    END IF;

    RETURN jsonb_build_object('course_id', v_match_id, 'course_created', false,
                              'holes_populated', v_populated, 'match_score', v_match_score);
  END IF;

  -- Sin match y sin pares → no se crea; la ronda queda con course_name texto.
  IF p_par_per_hole IS NULL THEN
    RETURN jsonb_build_object('course_id', null, 'course_created', false,
                              'holes_populated', false, 'match_score', v_match_score);
  END IF;

  -- Sin match y CON pares → crear cancha user_added (auto-ingesta).
  SELECT SUM((val)::int) INTO v_par_total
  FROM jsonb_each_text(p_par_per_hole) AS j(k, val);

  BEGIN
    INSERT INTO courses (nombre, par_total, fuente, activa, pais)
    VALUES (p_course_name, v_par_total, 'user_added', true, 'CL')
    RETURNING id INTO v_new_course_id;
    v_created := true;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO v_new_course_id FROM courses
    WHERE lower(nombre) = lower(p_course_name) AND fuente = 'user_added'
    LIMIT 1;
    IF v_new_course_id IS NULL THEN
      RAISE EXCEPTION 'resolve_and_link_course: race recovery failed for course %', p_course_name;
    END IF;
  END;

  IF v_created THEN
    INSERT INTO course_holes (course_id, numero, par)
    SELECT v_new_course_id, (k::int), (val::int)
    FROM jsonb_each_text(p_par_per_hole) AS j(k, val);
    v_populated := true;
  END IF;

  RETURN jsonb_build_object('course_id', v_new_course_id, 'course_created', v_created,
                            'holes_populated', v_populated, 'match_score', null);
END;
$function$;
CREATE OR REPLACE FUNCTION public.resolver_golpes_tardios(p_ronda_id uuid, p_de_user_id uuid, p_vistos jsonb, p_usar boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_estado text;
  v_es_demo boolean;
  v_ids uuid[];
  v_omitidos smallint[];
  v_cambiados smallint[];
  v_aplicar uuid[];
  v_visto_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;
  IF p_usar IS NULL OR p_de_user_id IS NULL OR p_vistos IS NULL OR jsonb_typeof(p_vistos) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;
  -- Cada visto: {"id": uuid, "actual": golpes | null}. Un id que no es uuid es un cliente roto: P0004, no 22P02.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_vistos) v
             WHERE jsonb_typeof(v) <> 'object' OR jsonb_typeof(v -> 'id') IS DISTINCT FROM 'string'
                OR (v ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN
    RAISE EXCEPTION 'INVALID_INPUT' USING ERRCODE = 'P0004';
  END IF;
  SELECT COALESCE(array_agg((v ->> 'id')::uuid), ARRAY[]::uuid[]) INTO v_visto_ids
  FROM jsonb_array_elements(p_vistos) v;

  -- La tarjeta es de un grupo de torneo y TODOS los grupos que apuntan a ella son de torneos de quien resuelve (la
  -- guarda tournament_groups_ronda_solo_por_servidor impide el enlace ajeno; esto es su respaldo).
  IF NOT EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.ronda_libre_id = p_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups g
             INNER JOIN public.tournaments t ON t.id = g.tournament_id
             WHERE g.ronda_libre_id = p_ronda_id AND NOT public.has_tournament_permission(t.id, 'play.run')) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'solo el organizador';
  END IF;

  -- Mismo orden que los upsert de golpes: la ronda primero, después las filas de la tarjeta FOR UPDATE. Al usar se
  -- marca el sello en la ronda: se toma FOR NO KEY UPDATE desde el principio (subirlo después, con un upsert esperando
  -- con la ronda FOR SHARE, sería un deadlock). Descartar no escribe la ronda: FOR SHARE.
  IF p_usar THEN
    SELECT rl.estado, rl.es_demo INTO v_estado, v_es_demo
    FROM public.rondas_libres rl WHERE rl.id = p_ronda_id FOR NO KEY UPDATE;
  ELSE
    SELECT rl.estado, rl.es_demo INTO v_estado, v_es_demo
    FROM public.rondas_libres rl WHERE rl.id = p_ronda_id FOR SHARE;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF p_usar AND v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Todas las filas de la ronda, por id (orden fijo entre resoluciones; un upsert toma una sola).
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  PERFORM 1 FROM public.ronda_equipos e WHERE e.ronda_id = p_ronda_id ORDER BY e.id FOR UPDATE;

  -- Solo lo que la hoja mostró, de esta tarjeta y este teléfono.
  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_ids
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.ronda_id = p_ronda_id AND gt.de_user_id = p_de_user_id AND gt.id = ANY (v_visto_ids);

  IF cardinality(v_ids) = 0 THEN
    RETURN jsonb_build_object('estado', 'nada', 'filas', 0, 'omitidos', '[]'::jsonb, 'cambiados', '[]'::jsonb);
  END IF;

  -- Descartar no toca la tarjeta: lo visto no importa.
  IF NOT p_usar THEN
    DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_ids);
    RETURN jsonb_build_object('estado', 'descartado', 'filas', cardinality(v_ids), 'omitidos', '[]'::jsonb,
                              'cambiados', '[]'::jsonb);
  END IF;

  -- Un equipo ya terminado no se reabre (ronda_equipos_terminado_guard lo corta igual; acá con su motivo).
  IF EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios gt
             INNER JOIN public.ronda_equipos e ON e.id = gt.equipo_id
             WHERE gt.id = ANY (v_ids) AND e.terminado_at IS NOT NULL) THEN
    RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
  END IF;

  -- Hoyos que no se reabren (Regla 3.2b): dado en alguna tarjeta de la ronda (la ronda es el match), o lo que llegó
  -- trae dos −1 en el mismo hoyo. Sus filas no se aplican y quedan pendientes.
  SELECT COALESCE(array_agg(DISTINCT gt.hoyo ORDER BY gt.hoyo), ARRAY[]::smallint[]) INTO v_omitidos
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.id = ANY (v_ids)
    AND (EXISTS (SELECT 1 FROM public.ronda_libre_jugadores j
                 WHERE j.ronda_id = p_ronda_id AND j.scores -> gt.hoyo::text = '-1'::jsonb)
         OR EXISTS (SELECT 1 FROM public.ronda_equipos e
                    WHERE e.ronda_id = p_ronda_id AND e.scores -> gt.hoyo::text = '-1'::jsonb)
         OR (SELECT count(*) FROM public.ronda_libre_golpes_tardios o
             WHERE o.id = ANY (v_ids) AND o.hoyo = gt.hoyo AND o.golpes = -1) > 1);

  -- Hoyos que cambiaron en la tarjeta desde que la hoja los mostró (bajo el FOR UPDATE de arriba: nadie escribe la
  -- tarjeta entre esta comparación y el UPDATE). JSON null y ausente valen lo mismo: vacío. Un dado ya está en
  -- `omitidos` y no se repite acá.
  SELECT COALESCE(array_agg(DISTINCT gt.hoyo ORDER BY gt.hoyo), ARRAY[]::smallint[]) INTO v_cambiados
  FROM public.ronda_libre_golpes_tardios gt
  INNER JOIN jsonb_array_elements(p_vistos) v ON (v ->> 'id')::uuid = gt.id
  LEFT JOIN public.ronda_libre_jugadores j ON j.id = gt.jugador_id AND j.ronda_id = p_ronda_id
  LEFT JOIN public.ronda_equipos e ON e.id = gt.equipo_id AND e.ronda_id = p_ronda_id
  WHERE gt.id = ANY (v_ids) AND NOT (gt.hoyo = ANY (v_omitidos))
    AND NULLIF(COALESCE(j.scores, e.scores) -> gt.hoyo::text, 'null'::jsonb)
        IS DISTINCT FROM NULLIF(v -> 'actual', 'null'::jsonb);

  SELECT COALESCE(array_agg(gt.id), ARRAY[]::uuid[]) INTO v_aplicar
  FROM public.ronda_libre_golpes_tardios gt
  WHERE gt.id = ANY (v_ids) AND NOT (gt.hoyo = ANY (v_omitidos)) AND NOT (gt.hoyo = ANY (v_cambiados));

  -- La misma escritura que upsert_ronda_libre_scores con un delta de golpes: `scores || delta` y los golpes
  -- borran la X de su hoyo.
  UPDATE public.ronda_libre_jugadores j
  SET scores = COALESCE(j.scores, '{}'::jsonb) || d.delta,
      fuera_del_hoyo = j.fuera_del_hoyo - d.hoyos
  FROM (
    SELECT gt.jugador_id,
           jsonb_object_agg(gt.hoyo::text, gt.golpes) AS delta,
           array_agg(gt.hoyo::text) AS hoyos
    FROM public.ronda_libre_golpes_tardios gt
    WHERE gt.id = ANY (v_aplicar) AND gt.jugador_id IS NOT NULL
    GROUP BY gt.jugador_id
  ) d
  WHERE j.id = d.jugador_id AND j.ronda_id = p_ronda_id;

  -- La misma escritura que upsert_ronda_equipos_scores: `scores || delta`.
  UPDATE public.ronda_equipos e
  SET scores = COALESCE(e.scores, '{}'::jsonb) || d.delta
  FROM (
    SELECT gt.equipo_id, jsonb_object_agg(gt.hoyo::text, gt.golpes) AS delta
    FROM public.ronda_libre_golpes_tardios gt
    WHERE gt.id = ANY (v_aplicar) AND gt.equipo_id IS NOT NULL
    GROUP BY gt.equipo_id
  ) d
  WHERE e.id = d.equipo_id AND e.ronda_id = p_ronda_id;

  DELETE FROM public.ronda_libre_golpes_tardios gt WHERE gt.id = ANY (v_aplicar);

  -- El sello: el anotador vigente repinta (su pantalla y su reenvío de Finalizar no pisan lo usado).
  IF cardinality(v_aplicar) > 0 THEN
    UPDATE public.rondas_libres SET tardios_usados_at = clock_timestamp() WHERE id = p_ronda_id;
  END IF;

  RETURN jsonb_build_object('estado', 'usado', 'filas', cardinality(v_aplicar), 'omitidos', to_jsonb(v_omitidos),
                            'cambiados', to_jsonb(v_cambiados));
END;
$function$;
CREATE OR REPLACE FUNCTION public.restamp_round_metrics_target(p_user uuid, p_target numeric)
 RETURNS void
 LANGUAGE sql
AS $function$
  UPDATE round_metrics
  SET target_at_time = p_target,
      delta_vs_target_handicap =
        round((delta_vs_handicap_expected + handicap_at_time - p_target)::numeric, 1)
  WHERE user_id = p_user
    AND handicap_at_time IS NOT NULL;
$function$;
CREATE OR REPLACE FUNCTION public.rls_write_policies_audit()
 RETURNS TABLE(tablename text, policyname text, permissive text, roles text[], cmd text, qual text, with_check text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT p.tablename::text, p.policyname::text, p.permissive::text,
         p.roles::text[], p.cmd::text, p.qual::text, p.with_check::text
  FROM pg_catalog.pg_policies p
  WHERE p.schemaname = 'public'
  ORDER BY p.tablename, p.cmd, p.policyname;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_anotador_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.anotador_user_id IS NOT NULL
     AND NEW.anotador_user_id IS DISTINCT FROM auth.uid()
     AND (TG_OP = 'INSERT' OR NEW.anotador_user_id IS DISTINCT FROM OLD.anotador_user_id) THEN
    RAISE EXCEPTION 'ANOTADOR_AJENO' USING ERRCODE = '42501',
      DETAIL = 'un equipo se reclama con reclamar_equipo_de_ronda; desde el cliente solo puedes ponerte a ti';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_anotador_nombre()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.anotador_user_id IS NULL THEN
    NEW.anotador_nombre := NULL;
  ELSE
    NEW.anotador_nombre := (SELECT p.name FROM public.profiles p WHERE p.id = NEW.anotador_user_id);
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_drives_solo_por_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW.drives IS DISTINCT FROM OLD.drives THEN
    RAISE EXCEPTION 'DRIVES_SOLO_POR_RPC' USING ERRCODE = '42501',
      DETAIL = 'los drives se marcan con marcar_drive_equipo';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    NEW.handicap_origen IS DISTINCT FROM OLD.handicap_origen
    OR (OLD.handicap_origen = 'club' AND (
      NEW.handicap_equipo IS DISTINCT FROM OLD.handicap_equipo
      OR NEW.handicap_equipo_juego IS DISTINCT FROM OLD.handicap_equipo_juego
    ))
  ) THEN
    RAISE EXCEPTION 'HANDICAP_DE_CLUB_SOLO_POR_RPC' USING ERRCODE = '42501',
      DETAIL = 'el hándicap de un equipo de club se escribe con escribir_handicap_de_equipo_de_club';
  END IF;
  IF current_user IN ('anon', 'authenticated') AND OLD.handicap_origen = 'comite' AND (
    NEW.handicap_equipo IS DISTINCT FROM OLD.handicap_equipo
    OR NEW.handicap_equipo_juego IS DISTINCT FROM OLD.handicap_equipo_juego
  ) THEN
    RAISE EXCEPTION 'HANDICAP_DEL_COMITE_FIJO' USING ERRCODE = '42501',
      DETAIL = 'el hándicap que escribió el comité no se cambia desde la ronda';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_scores_de_su_anotador()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Mismo predicado que upsert_ronda_equipos_scores. Si RLS no deja leer la ronda, admin_mode sale NULL y bloquea.
  IF current_user IN ('anon', 'authenticated')
     AND OLD.handicap_origen = 'club'
     AND (SELECT rl.admin_mode FROM public.rondas_libres rl WHERE rl.id = OLD.ronda_id) IS NOT TRUE
     AND OLD.anotador_user_id IS NOT NULL
     AND OLD.anotador_user_id IS DISTINCT FROM auth.uid()
     AND NEW.scores IS DISTINCT FROM OLD.scores THEN
    RAISE EXCEPTION 'EQUIPO_DE_OTRO_ANOTADOR' USING ERRCODE = '42501',
      DETAIL = 'este equipo lo anota otro celular; para anotarlo tú, libéralo primero';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_equipos_terminado_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Un equipo nace jugando: la policy manage_ronda_equipos deja insertar al creador, pero no ya terminado.
    IF current_user IN ('anon', 'authenticated') AND NEW.terminado_at IS NOT NULL THEN
      RAISE EXCEPTION 'TERMINADO_SOLO_POR_RPC' USING ERRCODE = '42501',
        DETAIL = 'un equipo se termina con terminar_equipo_de_ronda';
    END IF;
    RETURN NEW;
  END IF;
  IF current_user IN ('anon', 'authenticated') AND NEW.terminado_at IS DISTINCT FROM OLD.terminado_at THEN
    RAISE EXCEPTION 'TERMINADO_SOLO_POR_RPC' USING ERRCODE = '42501',
      DETAIL = 'un equipo se termina con terminar_equipo_de_ronda y se reabre con reabrir_equipo_de_ronda';
  END IF;
  IF OLD.terminado_at IS NOT NULL AND NEW.terminado_at IS NOT NULL AND NEW.scores IS DISTINCT FROM OLD.scores THEN
    RAISE EXCEPTION 'EQUIPO_TERMINADO' USING ERRCODE = 'P0003', DETAIL = 'equipo_terminado';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_equipo_falta_handicap(p_modo text, p_origen text, p_handicap numeric)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT p_modo IS NOT DISTINCT FROM 'neto' AND p_origen IS NOT DISTINCT FROM 'club' AND p_handicap IS NULL;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_falta_handicap_de_club(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.rondas_libres rl
    JOIN public.ronda_equipos re ON re.ronda_id = rl.id
    WHERE rl.id = p_ronda_id
      AND public.ronda_libre_equipo_falta_handicap(rl.modo_juego, re.handicap_origen, re.handicap_equipo)
  );
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_jugadores_hcp_a_mano_vigente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  -- Un handicap nuevo sin una marca nueva: el índice lo eligió alguien, ya no sale del HCP escrito.
  IF NEW.handicap IS DISTINCT FROM OLD.handicap AND NEW.hcp_a_mano IS NOT DISTINCT FROM OLD.hcp_a_mano THEN
    NEW.hcp_a_mano := NULL;
    NEW.indice_propio := NULL;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_cambios jsonb;
  v_estado text;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  -- Mover una tarjeta de ronda solo lo hace colocar_inscrito_en_grupo (SECURITY DEFINER), nunca la tabla.
  IF TG_OP = 'UPDATE' AND NEW.ronda_id IS DISTINCT FROM OLD.ronda_id THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda_id no cambia por la tabla';
  END IF;

  IF NEW.scores IS NOT NULL AND jsonb_typeof(NEW.scores) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DELTA' USING ERRCODE = 'P0004';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.validate_score_delta(NEW.scores);
    IF COALESCE(NEW.scores, '{}'::jsonb) = '{}'::jsonb THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.scores IS NOT DISTINCT FROM OLD.scores THEN
    RETURN NEW;
  END IF;

  -- Mismo predicado y mismo bloqueo que upsert_ronda_libre_scores: con estado NULL tampoco se escribe.
  SELECT rl.estado INTO v_estado FROM public.rondas_libres rl WHERE rl.id = NEW.ronda_id FOR SHARE;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
    INTO v_cambios
    FROM jsonb_each(COALESCE(NEW.scores, '{}'::jsonb)) n
   WHERE (COALESCE(OLD.scores, '{}'::jsonb) -> n.key) IS DISTINCT FROM n.value;
  PERFORM public.validate_score_delta(v_cambios);

  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_tarjeta_completa(p_scores jsonb, p_holes integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT (
    SELECT count(*) FROM jsonb_object_keys(
      CASE WHEN jsonb_typeof(p_scores) = 'object' THEN p_scores ELSE '{}'::jsonb END
    ) k
    WHERE k ~ '^[0-9]+$' AND k::int >= 1
  ) >= COALESCE(p_holes, 18);
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_tarjeta_tiene_golpes(p_scores jsonb, p_fuera_del_hoyo jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(p_fuera_del_hoyo, '{}'::jsonb) <> '{}'::jsonb
    OR EXISTS (
      SELECT 1
      FROM jsonb_each(CASE WHEN jsonb_typeof(p_scores) = 'object' THEN p_scores ELSE '{}'::jsonb END) e
      WHERE jsonb_typeof(e.value) = 'number'
    );
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_tiene_golpes(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.ronda_libre_primer_golpe m WHERE m.ronda_id = p_ronda_id)
    OR EXISTS (
      SELECT 1
      FROM public.ronda_libre_jugadores j
      WHERE j.ronda_id = p_ronda_id
        AND public.ronda_libre_tarjeta_tiene_golpes(j.scores, j.fuera_del_hoyo)
    );
$function$;
CREATE OR REPLACE FUNCTION public.ronda_libre_x_sin_golpes(p_scores jsonb, p_fuera jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN jsonb_typeof(p_fuera) IS DISTINCT FROM 'object' THEN false
    WHEN p_fuera = '{}'::jsonb THEN true
    ELSE NOT EXISTS (SELECT 1 FROM jsonb_each(p_fuera) e
                     WHERE e.value <> 'true'::jsonb OR e.key !~ '^([1-9]|1[0-9]|2[0-7])$')
     AND NOT (COALESCE(p_scores, '{}'::jsonb) ?| ARRAY(SELECT jsonb_object_keys(p_fuera)))
  END
$function$;
CREATE OR REPLACE FUNCTION public.rondas_libres_anotador_solo_por_rpc()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND (NEW.anotador_turno IS DISTINCT FROM OLD.anotador_turno
          OR NEW.anotadores_previos IS DISTINCT FROM OLD.anotadores_previos
          OR NEW.admin_mode IS DISTINCT FROM OLD.admin_mode
          OR NEW.admin_user_id IS DISTINCT FROM OLD.admin_user_id) THEN
    RAISE EXCEPTION 'El anotador de la ronda se cambia con cambiar_anotador_de_grupo'
      USING ERRCODE = '42501', DETAIL = 'anotador_solo_por_rpc';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.rondas_libres_creador_solo_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW.creador_id IS DISTINCT FROM OLD.creador_id THEN
    RAISE EXCEPTION 'El creador de la ronda no se cambia' USING ERRCODE = '42501', DETAIL = 'creador_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.rondas_libres_si_solo_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND ((TG_OP = 'INSERT' AND NEW.si_course_id IS NOT NULL)
          OR (TG_OP = 'UPDATE' AND NEW.si_course_id IS DISTINCT FROM OLD.si_course_id)) THEN
    RAISE EXCEPTION 'La tabla de SI del match la fija el servidor'
      USING ERRCODE = '42501', DETAIL = 'si_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.rondas_libres_stableford_solo_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND ((TG_OP = 'INSERT' AND NEW.stableford_points IS NOT NULL)
          OR (TG_OP = 'UPDATE' AND NEW.stableford_points IS DISTINCT FROM OLD.stableford_points)) THEN
    RAISE EXCEPTION 'Los puntos Stableford de la tarjeta los fija el servidor'
      USING ERRCODE = '42501', DETAIL = 'stableford_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.search_chunks_hybrid(query_embedding public.vector, query_text text, alpha numeric DEFAULT 0.7, top_k integer DEFAULT 20, jurisdictions text[] DEFAULT NULL::text[], block_filter text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, source_id uuid, breadcrumb text, content text, vec_score numeric, bm25_score numeric, final_score numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
BEGIN
  RETURN QUERY
  WITH vec AS (
    SELECT c.id, (1 - (c.embedding <=> query_embedding))::numeric AS vs
    FROM knowledge_chunks c
    WHERE c.embedding IS NOT NULL
      AND (block_filter IS NULL OR c.block_key = block_filter)
      AND (jurisdictions IS NULL OR EXISTS (
            SELECT 1 FROM knowledge_sources s
            WHERE s.id = c.source_id AND s.jurisdiction = ANY(jurisdictions)))
    ORDER BY c.embedding <=> query_embedding
    LIMIT 50
  ),
  bm AS (
    SELECT c.id, ts_rank_cd(c.tsv, plainto_tsquery('simple', query_text))::numeric AS bs
    FROM knowledge_chunks c
    WHERE (block_filter IS NULL OR c.block_key = block_filter)
      AND (jurisdictions IS NULL OR EXISTS (
            SELECT 1 FROM knowledge_sources s
            WHERE s.id = c.source_id AND s.jurisdiction = ANY(jurisdictions)))
      AND c.tsv @@ plainto_tsquery('simple', query_text)
    ORDER BY bs DESC
    LIMIT 50
  ),
  unioned AS (
    SELECT COALESCE(vec.id, bm.id) AS id,
           COALESCE(vec.vs, 0) AS vs,
           COALESCE(bm.bs, 0) AS bs
    FROM vec FULL OUTER JOIN bm ON vec.id = bm.id
  ),
  max_bm AS (SELECT GREATEST(MAX(bs), 0.001::numeric) AS m FROM unioned)
  SELECT c.id,
         c.source_id,
         c.breadcrumb,
         c.content,
         u.vs AS vec_score,
         (u.bs / mb.m)::numeric AS bm25_score,
         (alpha * u.vs + (1 - alpha) * (u.bs / mb.m))::numeric AS final_score
  FROM unioned u
  JOIN knowledge_chunks c ON c.id = u.id
  CROSS JOIN max_bm mb
  ORDER BY final_score DESC
  LIMIT top_k;
END;
$function$;
CREATE OR REPLACE FUNCTION public.skins_congelado_jugador()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda uuid;
BEGIN
  -- Marca permanente del primer golpe de un Skins.
  IF TG_OP <> 'DELETE'
     AND public.ronda_libre_tarjeta_tiene_golpes(NEW.scores, NEW.fuera_del_hoyo)
     AND NOT EXISTS (SELECT 1 FROM public.ronda_libre_primer_golpe m WHERE m.ronda_id = NEW.ronda_id)
     AND EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = NEW.ronda_id AND rl.formato_juego = 'skins') THEN
    INSERT INTO public.ronda_libre_primer_golpe (ronda_id) VALUES (NEW.ronda_id) ON CONFLICT (ronda_id) DO NOTHING;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.handicap IS NOT DISTINCT FROM OLD.handicap
     AND NEW.tees IS NOT DISTINCT FROM OLD.tees
     AND NEW.ronda_id IS NOT DISTINCT FROM OLD.ronda_id THEN
    RETURN NEW;
  END IF;

  FOREACH v_ronda IN ARRAY ARRAY[
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.ronda_id END,
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.ronda_id END
  ] LOOP
    CONTINUE WHEN v_ronda IS NULL;
    -- Solo el skins. Si la ronda se está borrando entera (DELETE en cascada), esta transacción ya no la ve y pasa.
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.rondas_libres rl WHERE rl.id = v_ronda AND rl.formato_juego = 'skins');
    IF public.ronda_libre_tiene_golpes(v_ronda) THEN
      IF TG_OP = 'INSERT' THEN
        RAISE EXCEPTION 'SKINS_CONGELADO: el Skins ya empezó. Solo se suman jugadores antes del primer golpe.'
          USING ERRCODE = 'P0003';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'SKINS_CONGELADO: el Skins ya empezó. Desde el primer golpe no se saca a un jugador (si se retira, va como retiro).'
          USING ERRCODE = 'P0003';
      END IF;
      RAISE EXCEPTION 'SKINS_CONGELADO: el Skins ya empezó. Desde el primer golpe no se cambian índices ni tees.'
        USING ERRCODE = 'P0003';
    END IF;
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.skins_congelado_ronda()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.reglas_juego ? 'congelado' AND COALESCE(auth.role(), '') <> 'service_role' THEN
      RAISE EXCEPTION 'SKINS_CONGELADO: los golpes del Skins los fija el servidor al crear la ronda.'
        USING ERRCODE = 'P0003';
    END IF;
    RETURN NEW;
  END IF;

  -- Lo congelado solo lo cambia el servidor, en CUALQUIER formato: si no, se forjaba pasando la ronda a otro formato,
  -- cambiando lo congelado y volviendo al Skins (con la huella intacta, lo congelado forjado calzaba).
  IF (OLD.reglas_juego -> 'congelado') IS DISTINCT FROM (NEW.reglas_juego -> 'congelado')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'SKINS_CONGELADO: los golpes del Skins los fija el servidor al crear la ronda.'
      USING ERRCODE = 'P0003';
  END IF;

  -- Una ronda no entra ni sale del Skins después de creada (ningún camino de la app lo hace: el formato solo se
  -- escribe al crear, y colocar_inscrito_en_grupo solo pone formatos de torneo, que no incluyen 'skins').
  IF (COALESCE(OLD.formato_juego, '') = 'skins') <> (COALESCE(NEW.formato_juego, '') = 'skins')
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'SKINS_CONGELADO: una ronda no se convierte en Skins ni deja de serlo después de creada.'
      USING ERRCODE = 'P0003';
  END IF;

  IF OLD.formato_juego IS DISTINCT FROM 'skins' AND NEW.formato_juego IS DISTINCT FROM 'skins' THEN
    RETURN NEW;
  END IF;

  IF NEW.reglas_juego IS NOT DISTINCT FROM OLD.reglas_juego
     AND NEW.hcp_pct IS NOT DISTINCT FROM OLD.hcp_pct
     AND NEW.modo_juego IS NOT DISTINCT FROM OLD.modo_juego
     AND NEW.tees IS NOT DISTINCT FROM OLD.tees
     AND NEW.course_id IS NOT DISTINCT FROM OLD.course_id
     AND NEW.recorridos IS NOT DISTINCT FROM OLD.recorridos
     AND NEW.holes IS NOT DISTINCT FROM OLD.holes
     AND NEW.hoyo_inicio IS NOT DISTINCT FROM OLD.hoyo_inicio
     AND NEW.formato_juego IS NOT DISTINCT FROM OLD.formato_juego THEN
    RETURN NEW;
  END IF;

  -- La fila ya está bloqueada (BEFORE UPDATE): un golpe en vuelo (upsert_ronda_libre_scores toma la ronda FOR SHARE)
  -- terminó antes de llegar acá, y esta consulta lo ve.
  IF public.ronda_libre_tiene_golpes(OLD.id) THEN
    RAISE EXCEPTION 'SKINS_CONGELADO: el Skins ya empezó. Desde el primer golpe no se cambian las reglas, la cancha ni los hoyos.'
      USING ERRCODE = 'P0003';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.skins_ronda_empezada(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.ronda_libre_tiene_golpes(p_ronda_id)
    OR EXISTS (SELECT 1 FROM public.ronda_libre_puntitos p WHERE p.ronda_id = p_ronda_id)
    OR EXISTS (SELECT 1 FROM public.ronda_libre_retiros r WHERE r.ronda_id = p_ronda_id);
$function$;
CREATE OR REPLACE FUNCTION public.soltar_tarjeta_del_cruce(p_group_id uuid, p_ronda_id uuid, p_solo_incompleta boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_t       uuid;
  v_ronda   uuid;
  v_estado  text;
  v_n       integer;
BEGIN
  IF p_solo_incompleta IS NULL THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: falta solo_incompleta' USING ERRCODE = '22023';
  END IF;
  SELECT tournament_id INTO v_t FROM public.tournament_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: el grupo no existe' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.bloquear_llave(v_t);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('grupos:' || v_t::text, 0));

  IF NOT EXISTS (SELECT 1 FROM public.tournament_bracket_matches m WHERE m.group_id = p_group_id) THEN
    RAISE EXCEPTION 'soltar_tarjeta_del_cruce: el grupo no es de un cruce' USING ERRCODE = 'P0003';
  END IF;
  SELECT ronda_libre_id INTO v_ronda FROM public.tournament_groups WHERE id = p_group_id FOR UPDATE;
  PERFORM 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id ORDER BY gp.player_id FOR UPDATE;
  IF v_ronda IS DISTINCT FROM p_ronda_id
     OR (p_solo_incompleta AND NOT EXISTS (
           SELECT 1 FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id AND gp.jugador_ronda_id IS NULL)) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'resuelto');
  END IF;

  SELECT estado INTO v_estado FROM public.rondas_libres WHERE id = p_ronda_id FOR UPDATE;
  PERFORM 1 FROM public.ronda_libre_jugadores j WHERE j.ronda_id = p_ronda_id ORDER BY j.id FOR UPDATE;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'cerrada');
  END IF;
  IF public.tarjeta_jugada(p_ronda_id) THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'con-golpes');
  END IF;
  SELECT count(*) INTO v_n FROM public.tournament_group_players gp WHERE gp.group_id = p_group_id;
  IF v_n <> 2 THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'jugadores');
  END IF;

  BEGIN
    UPDATE public.tournament_group_players SET jugador_ronda_id = NULL WHERE group_id = p_group_id;
    UPDATE public.tournament_groups SET ronda_libre_id = NULL WHERE id = p_group_id;
    DELETE FROM public.rondas_libres WHERE id = p_ronda_id;
  EXCEPTION WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('deshecho', false, 'motivo', 'con-datos');
  END;
  RETURN jsonb_build_object('deshecho', true, 'motivo', null);
END;
$function$;
CREATE OR REPLACE FUNCTION public.tarjeta_jugada(p_ronda_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT public.skins_ronda_empezada(p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_equipos re
                  WHERE re.ronda_id = p_ronda_id
                    AND (public.tarjeta_tiene_anotaciones(re.scores) OR COALESCE(re.drives, '{}'::jsonb) <> '{}'::jsonb))
      OR EXISTS (SELECT 1 FROM public.ronda_libre_golpes_tardios t WHERE t.ronda_id = p_ronda_id)
      OR EXISTS (SELECT 1 FROM public.ronda_libre_juego_orden o WHERE o.ronda_id = p_ronda_id);
$function$;
CREATE OR REPLACE FUNCTION public.tarjeta_tiene_anotaciones(p_scores jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT jsonb_typeof(p_scores) = 'object'
     AND EXISTS (SELECT 1 FROM jsonb_each(p_scores) e WHERE jsonb_typeof(e.value) = 'number');
$function$;
CREATE OR REPLACE FUNCTION public.terminar_equipo_de_ronda(p_codigo text, p_equipo_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_admin_mode boolean;
  v_creador uuid;
  v_holes integer;
  v_modo text;
  v_equipo_id uuid;
  v_origen text;
  v_anotador uuid;
  v_scores jsonb;
  v_hcp numeric;
  v_pendientes integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'sin sesión';
  END IF;

  -- La ronda FOR UPDATE (no FOR SHARE): dos «terminar» a la vez se ordenan aquí y el segundo ve la marca del primero.
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode, rl.creador_id, COALESCE(rl.holes, 18), rl.modo_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode, v_creador, v_holes, v_modo
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR UPDATE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.handicap_origen, re.anotador_user_id, re.scores, re.handicap_equipo
      INTO v_equipo_id, v_origen, v_anotador, v_scores, v_hcp
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  -- Mismos predicados de modo que reclamar_equipo_de_ronda: solo equipos de club de una ronda de un celular por equipo.
  IF v_admin_mode IS TRUE THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de un celular';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_groups tg WHERE tg.ronda_libre_id = v_ronda_id) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda de torneo';
  END IF;
  IF v_origen IS DISTINCT FROM 'club' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo no es de club';
  END IF;
  -- IS NOT DISTINCT FROM: con anotador NULL, `=` daría NULL y el IF no cortaría.
  IF NOT (
    v_anotador IS NOT DISTINCT FROM v_uid
    OR (v_anotador IS NULL AND v_creador IS NOT DISTINCT FROM v_uid)
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
  END IF;

  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  IF NOT public.ronda_libre_tarjeta_completa(v_scores, v_holes) THEN
    RETURN jsonb_build_object('estado', 'incompleto');
  END IF;

  -- Neto sin el hándicap del club: el resultado no se puede cerrar todavía (se escribe y se vuelve a terminar).
  IF public.ronda_libre_equipo_falta_handicap(v_modo, v_origen, v_hcp) THEN
    RETURN jsonb_build_object('estado', 'falta_handicap');
  END IF;

  UPDATE public.ronda_equipos
  SET terminado_at = COALESCE(terminado_at, now())
  WHERE id = v_equipo_id;

  SELECT count(*) INTO v_pendientes
  FROM public.ronda_equipos re
  WHERE re.ronda_id = v_ronda_id AND re.terminado_at IS NULL;

  IF v_pendientes = 0 THEN
    UPDATE public.rondas_libres SET estado = 'finalizada' WHERE id = v_ronda_id AND estado = 'en_curso';
    RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', true);
  END IF;

  RETURN jsonb_build_object('estado', 'ok', 'ronda_cerrada', false);
END;
$function$;
CREATE OR REPLACE FUNCTION public.timba_registrar_secuencia(p_ronda_id uuid, p_clave text, p_seq bigint, p_dispositivo uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_seq IS NULL OR p_dispositivo IS NULL THEN
    RETURN true;
  END IF;
  INSERT INTO public.ronda_libre_juego_orden AS o (ronda_id, clave, dispositivo, seq)
  VALUES (p_ronda_id, p_clave, p_dispositivo, p_seq)
  ON CONFLICT (ronda_id, clave, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
  RETURN FOUND;
END;
$function$;
CREATE OR REPLACE FUNCTION public.timba_ronda_para_escribir(p_codigo text, p_jugador_id uuid)
 RETURNS TABLE(ronda_id uuid, reglas jsonb, holes integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_formato text;
  v_reglas jsonb;
  v_holes integer;
  v_user_id uuid;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
BEGIN
  SELECT rl.id, rl.estado, rl.es_demo, rl.formato_juego, rl.reglas_juego, rl.holes, rlj.user_id
    INTO v_ronda_id, v_estado, v_es_demo, v_formato, v_reglas, v_holes, v_user_id
  FROM public.rondas_libres rl
  INNER JOIN public.ronda_libre_jugadores rlj ON rlj.ronda_id = rl.id
  WHERE rlj.id = p_jugador_id AND rl.codigo = p_codigo
  -- Mismo lock que upsert_ronda_libre_scores: lo toma la RPC que llama (misma transacción) hasta confirmar.
  FOR SHARE OF rl;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;
  -- Timba o Skins (migración 20261125100000): los dos tienen puntos especiales y retiros.
  IF v_formato NOT IN ('personalizado', 'skins') OR v_reglas IS NULL THEN
    RAISE EXCEPTION 'RONDA_SIN_JUEGO' USING ERRCODE = '22023';
  END IF;
  -- Siempre con sesión (nada para anon). Al invitado sin cuenta (user_id NULL) lo marca solo quien anota la
  -- ronda (creador, marcador o un jugador de ella): antes bastaba tener el código.
  IF NOT (
    v_is_service
    -- IS NOT DISTINCT FROM y no `=`: con un invitado (user_id NULL) `=` da NULL, el IF NOT (NULL) no corta y el
    -- ajeno pasaría (lo cazó la prueba SQL).
    OR (v_uid IS NOT NULL AND (v_user_id IS NOT DISTINCT FROM v_uid OR public.puede_anotar_ronda(v_ronda_id)))
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN QUERY SELECT v_ronda_id, v_reglas, v_holes;
END;
$function$;
CREATE OR REPLACE FUNCTION public.torneo_con_grupos_fijos(p_tournament_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
           SELECT 1 FROM public.tournaments t
            WHERE t.id = p_tournament_id
              AND COALESCE(t.status, '') NOT IN ('draft', 'open')
         )
      OR EXISTS (
           SELECT 1 FROM public.tournament_groups g
            WHERE g.tournament_id = p_tournament_id
              AND g.ronda_libre_id IS NOT NULL
         );
$function$;
CREATE OR REPLACE FUNCTION public.torneos_dos_formatos_coherencia()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Los BEFORE ROW corren antes del WITH CHECK de la RLS: sin esto, un organizer_id ajeno pasaría la propiedad
  -- y el error (23505 vs 42501) revelaría vínculos ajenos. service_role (auth.uid() NULL) sigue pasando.
  -- Vincular une los miembros de los dos torneos: el actor necesita tournament.edit y members.manage en ambos.
  IF auth.uid() IS NOT NULL AND NOT (
       public.has_tournament_permission(NEW.torneo_primero, 'tournament.edit')
       AND public.has_tournament_permission(NEW.torneo_primero, 'members.manage')
       AND public.has_tournament_permission(NEW.torneo_segundo, 'tournament.edit')
       AND public.has_tournament_permission(NEW.torneo_segundo, 'members.manage')) THEN
    RAISE EXCEPTION 'Solo el organizador vincula sus torneos'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Propiedad antes que «ya vinculado»: un torneo ajeno da 403 antes que 409.
  IF (SELECT count(*) FROM public.tournaments t
      WHERE t.id IN (NEW.torneo_primero, NEW.torneo_segundo) AND t.organizer_id = NEW.organizer_id) <> 2 THEN
    RAISE EXCEPTION 'Solo se vinculan dos torneos del mismo organizador'
      USING ERRCODE = '42501', HINT = 'torneo_ajeno';
  END IF;
  -- Serializa vínculos concurrentes que comparten un torneo: (A,B) y (B,C) desde dos pestañas no ven la fila
  -- de la otra transacción y los UNIQUE por columna no cubren el cruce. Orden fijo (menor, mayor) = sin deadlock.
  PERFORM pg_advisory_xact_lock(hashtextextended(LEAST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended(GREATEST(NEW.torneo_primero, NEW.torneo_segundo)::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.torneos_dos_formatos e
    WHERE e.id <> NEW.id
      AND (e.torneo_primero IN (NEW.torneo_primero, NEW.torneo_segundo)
           OR e.torneo_segundo IN (NEW.torneo_primero, NEW.torneo_segundo))
  ) THEN
    RAISE EXCEPTION 'Ese torneo ya se juega junto a otro'
      USING ERRCODE = '23505', HINT = 'torneo_ya_vinculado';
  END IF;
  -- Vincular une los miembros (torneos_dos_formatos_unir_miembros): la unión cabe en el tope o no se vincula.
  IF (TG_OP = 'INSERT' OR NEW.torneo_primero IS DISTINCT FROM OLD.torneo_primero
                       OR NEW.torneo_segundo IS DISTINCT FROM OLD.torneo_segundo)
     AND (SELECT count(DISTINCT m.user_id) FROM public.tournament_members m
          WHERE m.tournament_id IN (NEW.torneo_primero, NEW.torneo_segundo)) > public.tournament_member_cap() THEN
    RAISE EXCEPTION 'TOPE_ADMINS' USING ERRCODE = '23514', HINT = 'tope_admins';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.torneos_dos_formatos_unir_miembros()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Primero los de torneo_primero en el segundo (su rol pisa); después los que solo estaban en el segundo.
  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT NEW.torneo_segundo, m.user_id, m.role, m.added_by
  FROM public.tournament_members m WHERE m.tournament_id = NEW.torneo_primero
  ON CONFLICT (tournament_id, user_id) DO UPDATE SET role = EXCLUDED.role
    WHERE public.tournament_members.role IS DISTINCT FROM EXCLUDED.role;
  INSERT INTO public.tournament_members (tournament_id, user_id, role, added_by)
  SELECT NEW.torneo_primero, m.user_id, m.role, m.added_by
  FROM public.tournament_members m WHERE m.tournament_id = NEW.torneo_segundo
  ON CONFLICT (tournament_id, user_id) DO NOTHING;
  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.touch_tournament_drafts_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin new.updated_at = now(); return new; end $function$;
CREATE OR REPLACE FUNCTION public.tournament_access_of(p_tournament_id uuid, p_user_id uuid)
 RETURNS TABLE(role text, permissions public.tournament_permission[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT r.role, r.permissions
  FROM public.tournaments t
  INNER JOIN public.tournament_roles r ON r.role = CASE
    WHEN t.organizer_id = p_user_id THEN 'owner'
    ELSE (SELECT m.role FROM public.tournament_members m WHERE m.tournament_id = t.id AND m.user_id = p_user_id)
  END
  WHERE t.id = p_tournament_id AND p_user_id IS NOT NULL;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_bracket_matches_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.bloquear_llave(NEW.tournament_id);
  IF EXISTS (SELECT 1 FROM public.players p
              WHERE p.id IN (NEW.player_a_id, NEW.player_b_id) AND p.tournament_id IS DISTINCT FROM NEW.tournament_id) THEN
    RAISE EXCEPTION 'llave: un jugador del cruce no es del torneo' USING ERRCODE = '23514';
  END IF;
  IF NEW.group_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.tournament_groups g WHERE g.id = NEW.group_id AND g.tournament_id = NEW.tournament_id) THEN
    RAISE EXCEPTION 'llave: el grupo del cruce no es del torneo' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.tournament_bracket_matches m
              WHERE m.tournament_id = NEW.tournament_id AND m.ronda = NEW.ronda AND m.id <> NEW.id
                AND (m.player_a_id IN (NEW.player_a_id, NEW.player_b_id) OR m.player_b_id IN (NEW.player_a_id, NEW.player_b_id))) THEN
    RAISE EXCEPTION 'llave: un jugador está en dos cruces de la ronda %', NEW.ronda USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_drafts_asegurar_dueno_colaborador()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  INSERT INTO public.tournament_draft_collaborators (draft_id, user_id, role, added_by)
  VALUES (NEW.id, NEW.owner_id, 'owner', NEW.owner_id)
  ON CONFLICT (draft_id, user_id) DO UPDATE SET role = 'owner';

  RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_drafts_publicacion_solo_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_permitido boolean;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_permitido := NEW.status = 'draft' AND NEW.tournament_id IS NULL AND NEW.pending_tournament_id IS NULL;
  ELSE
    v_permitido := NEW.tournament_id IS NOT DISTINCT FROM OLD.tournament_id
      AND NEW.pending_tournament_id IS NOT DISTINCT FROM OLD.pending_tournament_id
      AND (NEW.status = OLD.status OR NEW.status = 'archived');
  END IF;

  IF v_permitido IS NOT TRUE THEN
    RAISE EXCEPTION 'La publicación de un borrador la registra el servidor'
      USING ERRCODE = '42501', DETAIL = 'publicacion_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_group_players_tarjeta_solo_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.jugador_ronda_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.jugador_ronda_id IS DISTINCT FROM OLD.jugador_ronda_id) THEN
    RAISE EXCEPTION 'La tarjeta de un inscrito la enlaza el inicio del torneo'
      USING ERRCODE = '42501', DETAIL = 'tarjeta_solo_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_groups_ronda_solo_por_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.ronda_libre_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.ronda_libre_id IS DISTINCT FROM OLD.ronda_libre_id) THEN
    RAISE EXCEPTION 'La tarjeta de un grupo la enlaza el inicio del torneo'
      USING ERRCODE = '42501', DETAIL = 'ronda_solo_por_servidor';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_ids_with_permission(p_permission public.tournament_permission)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(array_agg(c.id), '{}'::uuid[])
  FROM (
    SELECT t.id FROM public.tournaments t WHERE t.organizer_id = auth.uid()
    UNION
    SELECT m.tournament_id FROM public.tournament_members m WHERE m.user_id = auth.uid()
  ) c
  WHERE public.has_tournament_permission(c.id, p_permission);
$function$;
CREATE OR REPLACE FUNCTION public.tournament_member_cap()
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT 3;
$function$;
CREATE OR REPLACE FUNCTION public.tournament_member_scope(p_tournament_id uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_tomados uuid[];
  v_torneos uuid[];
  v_tid uuid;
BEGIN
  -- Dos lecturas: la primera decide qué candados tomar (en orden); la segunda, ya con ellos, es la que vale.
  LOOP
    SELECT COALESCE(array_agg(x.tid ORDER BY x.tid), '{}') INTO v_torneos FROM (
      SELECT p_tournament_id AS tid
      UNION
      SELECT CASE WHEN e.torneo_primero = p_tournament_id THEN e.torneo_segundo ELSE e.torneo_primero END
      FROM public.torneos_dos_formatos e WHERE p_tournament_id IN (e.torneo_primero, e.torneo_segundo)
    ) x WHERE x.tid IS NOT NULL;
    EXIT WHEN v_tomados IS NOT NULL;
    v_tomados := v_torneos;
    FOREACH v_tid IN ARRAY v_tomados LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended(v_tid::text, 0));
    END LOOP;
  END LOOP;

  IF v_torneos = '{}' OR EXISTS (
    SELECT 1 FROM unnest(v_torneos) AS u(tid) WHERE NOT public.has_tournament_permission(u.tid, 'members.manage')
  ) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501', HINT = 'sin_permiso';
  END IF;
  IF NOT v_torneos <@ v_tomados THEN
    RAISE EXCEPTION 'CONFLICT' USING ERRCODE = '40001', HINT = 'vinculo_cambio';
  END IF;
  RETURN v_torneos;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournaments_organizer_id_solo_privilegiado()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.organizer_id IS DISTINCT FROM OLD.organizer_id
     AND current_user IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'FORBIDDEN: el dueño del torneo solo se cambia por una vía privilegiada'
      USING ERRCODE = '42501', HINT = 'organizer_id_privilegiado';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.tournaments_stableford_fijo_en_juego()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.stableford_points IS DISTINCT FROM OLD.stableford_points
     AND (OLD.status IS DISTINCT FROM 'draft'
          OR EXISTS (SELECT 1 FROM public.tournament_groups g WHERE g.tournament_id = OLD.id AND g.ronda_libre_id IS NOT NULL)
          OR EXISTS (SELECT 1 FROM public.hole_scores h JOIN public.rounds r ON r.id = h.round_id WHERE r.tournament_id = OLD.id)) THEN
    RAISE EXCEPTION 'Los puntos Stableford quedan fijos cuando el torneo deja de ser borrador'
      USING ERRCODE = '42501', DETAIL = 'stableford_fijo_en_juego';
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.unaccent_immutable(text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE STRICT
AS $function$
BEGIN
  RETURN public.unaccent($1);
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.upsert_ronda_equipos_scores(p_equipo_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid, p_turno integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_equipo_id uuid;
  v_scores jsonb;
  v_anotador uuid;
  v_origen text;
  v_admin_mode boolean;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
  v_escritura text;
BEGIN
  PERFORM public.validate_score_delta(p_delta);

  IF p_delta IS NULL OR p_delta = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  -- Primero la ronda (FOR SHARE), después el equipo (FOR UPDATE), en dos sentencias: el orden de
  -- upsert_ronda_libre_scores, el cierre, terminar_equipo_de_ronda y colocar_inscrito_en_grupo. Antes solo se
  -- tomaba el equipo; la ronda hace falta para que un cambio de anotador espere a este golpe (20261201100000).
  SELECT rl.id, rl.estado, rl.es_demo, rl.admin_mode
    INTO v_ronda_id, v_estado, v_es_demo, v_admin_mode
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT re.id, re.scores, re.anotador_user_id, re.handicap_origen
      INTO v_equipo_id, v_scores, v_anotador, v_origen
    FROM public.ronda_equipos re
    WHERE re.id = p_equipo_id AND re.ronda_id = v_ronda_id
    FOR UPDATE;
  END IF;

  IF v_ronda_id IS NULL OR v_equipo_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- Tarjeta de torneo con anotador: la escribe solo su anotador vigente (20261201100000).
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;

  IF v_escritura = 'ajeno' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'tarde' THEN
    -- Mismo trato que upsert_ronda_libre_scores: solo los hoyos que difieren, bajo el FOR UPDATE del equipo.
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.equipo_id = p_equipo_id
      AND t.de_user_id = v_uid
      AND t.hoyo IN (SELECT k::smallint FROM jsonb_object_keys(p_delta) k);
    INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, equipo_id, hoyo, golpes, de_user_id, turno)
    SELECT v_ronda_id, p_equipo_id, e.key::smallint, ((e.value #>> '{}')::numeric)::smallint, v_uid, p_turno
    FROM jsonb_each(p_delta) e
    WHERE (COALESCE(v_scores, '{}'::jsonb) -> e.key) IS DISTINCT FROM e.value;
    RETURN jsonb_build_object('anotador_desactivado', true);
  END IF;

  IF v_escritura = 'libre' THEN
    -- El anotador de un equipo (un celular por equipo) escribe SOLO ese equipo: v_anotador es el de esta fila, leído
    -- bajo su lock. puede_anotar_ronda (creador, marcador, jugadores) escribe los equipos SIN anotador (ver abajo).
    -- IS NOT DISTINCT FROM y no `=`: con el equipo sin anotador, `NULL = uid` es NULL y NOT (false OR NULL) también,
    -- y el IF no cortaría. La rama del anotador vale solo en un equipo de club de una ronda de un celular por equipo
    -- (admin_mode no TRUE). Rondas de torneo y demo no llegan acá con anotador: reclamar_equipo_de_ronda las rechaza
    -- y ronda_equipos_anotador_guard impide asignarlo desde el cliente (la demo, además, corta arriba).
    IF NOT (
      v_is_service
      OR (v_uid IS NOT NULL AND (
        public.puede_anotar_ronda(v_ronda_id)
        OR (v_origen = 'club' AND v_admin_mode IS NOT TRUE AND v_anotador IS NOT DISTINCT FROM v_uid)
      ))
    ) THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
    END IF;

    -- Un equipo con anotador lo escribe SOLO su anotador: tampoco el creador ni los jugadores (puede_anotar_ronda).
    -- Sin esto, el celular del creador y el del equipo podían pisarse el mismo hoyo (gana el último en llegar).
    -- Para anotarlo él, el creador lo libera primero (liberar_equipo_de_ronda). v_anotador se leyó bajo el FOR UPDATE.
    -- Mismo predicado que la rama del anotador de arriba (equipo de club, ronda sin admin_mode): fuera de él un
    -- anotador no da derechos, así que tampoco los quita (el creador sigue anotando, como en toda ronda de un celular).
    IF NOT v_is_service AND v_origen = 'club' AND v_admin_mode IS NOT TRUE
       AND v_anotador IS NOT NULL AND v_anotador IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'equipo_de_otro_anotador';
    END IF;
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_equipos_scores_orden AS o (equipo_id, dispositivo, seq)
    VALUES (p_equipo_id, p_dispositivo, p_seq)
    ON CONFLICT (equipo_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  UPDATE public.ronda_equipos
  SET scores = COALESCE(scores, '{}'::jsonb) || p_delta
  WHERE id = p_equipo_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;
CREATE OR REPLACE FUNCTION public.upsert_ronda_libre_scores(p_jugador_id uuid, p_codigo text, p_delta jsonb, p_seq bigint DEFAULT NULL::bigint, p_dispositivo uuid DEFAULT NULL::uuid, p_turno integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_ronda_id uuid;
  v_estado text;
  v_es_demo boolean;
  v_formato text;
  v_user_id uuid;
  v_scores jsonb;
  v_uid uuid := auth.uid();
  v_is_service boolean := COALESCE(auth.role(), '') = 'service_role';
  v_new_scores jsonb;
  v_x text[] := ARRAY[]::text[];
  v_quitar text[] := ARRAY[]::text[];
  v_golpes jsonb := p_delta;
  v_escritura text;
BEGIN
  -- "X" (Fuera del hoyo, solo skins) se separa de los golpes. Las claves de la X pasan por el mismo validador que
  -- las de golpes (canónicas, 1..27). Un delta que no es objeto lo rechaza validate_score_delta como siempre.
  IF p_delta IS NOT NULL AND jsonb_typeof(p_delta) = 'object' THEN
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_x
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"X"'::jsonb;
    v_golpes := p_delta - v_x;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_x) k));
    -- "sin_conceder" (deshacer «Gana el hoyo», QUITAR_CONCESION en src/golf/formats/match-play.ts): borra el CONCEDE
    -- (-1) de ese hoyo y nada más. Nunca se guarda; sus claves pasan por el mismo validador (20261203100000).
    SELECT COALESCE(array_agg(e.key), ARRAY[]::text[]) INTO v_quitar
    FROM jsonb_each(p_delta) e
    WHERE e.value = '"sin_conceder"'::jsonb;
    v_golpes := v_golpes - v_quitar;
    PERFORM public.validate_score_delta((SELECT jsonb_object_agg(k, 1) FROM unnest(v_quitar) k));
  END IF;
  PERFORM public.validate_score_delta(v_golpes);

  -- Primero la ronda (FOR SHARE), después el jugador (FOR UPDATE), en dos sentencias: el mismo orden que el cierre
  -- y los borrados de ronda (descartar_ronda_libre, DELETE con CASCADE), para que no se crucen en un deadlock.
  -- El cierre (finalizar_ronda_libre, FOR UPDATE; o un UPDATE directo) espera a que esta escritura confirme, y una
  -- que llega después ve el estado ya cerrado. Varias escrituras a la vez no se bloquean (SHARE con SHARE).
  -- cambiar_anotador_de_grupo toma la ronda FOR NO KEY UPDATE: espera a esta escritura, y la siguiente ve el cambio.
  SELECT rl.id, rl.estado, rl.es_demo, rl.formato_juego
    INTO v_ronda_id, v_estado, v_es_demo, v_formato
  FROM public.rondas_libres rl
  WHERE rl.codigo = p_codigo
  FOR SHARE;

  IF v_ronda_id IS NOT NULL THEN
    SELECT rlj.user_id, rlj.scores
      INTO v_user_id, v_scores
    FROM public.ronda_libre_jugadores rlj
    WHERE rlj.id = p_jugador_id AND rlj.ronda_id = v_ronda_id
    FOR UPDATE;
    IF NOT FOUND THEN
      v_ronda_id := NULL;
    END IF;
  END IF;

  IF v_ronda_id IS NULL THEN
    RAISE EXCEPTION 'RONDA_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;
  IF v_es_demo THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'ronda demo';
  END IF;
  IF v_estado IS DISTINCT FROM 'en_curso' THEN  -- con estado NULL, <> no cortaría
    RAISE EXCEPTION 'RONDA_FINALIZED' USING ERRCODE = 'P0002';
  END IF;

  -- La X existe solo en skins: en cualquier otro formato el delta se rechaza entero, como antes.
  -- (Un torneo no puede ser skins: la X nunca llega a una tarjeta de torneo.)
  IF cardinality(v_x) > 0 AND v_formato IS DISTINCT FROM 'skins' THEN
    RAISE EXCEPTION 'INVALID_DELTA: "X" solo vale en una ronda de skins' USING ERRCODE = 'P0004';
  END IF;

  -- Tarjeta de torneo con anotador: la escribe solo su anotador vigente (20261201100000).
  v_escritura := CASE WHEN v_is_service THEN 'libre'
                      ELSE public.escritura_de_tarjeta_de_torneo(v_ronda_id, p_turno) END;

  IF v_escritura = 'ajeno' THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003', DETAIL = 'tarjeta_de_otro_anotador';
  END IF;

  IF v_escritura = 'tarde' THEN
    -- Un anotador desactivado (o el mismo con un turno viejo): no toca la tarjeta. Guarda solo los hoyos que
    -- difieren de lo anotado, reemplazando lo que él ya había dejado en esos hoyos (bajo el FOR UPDATE del jugador).
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.jugador_id = p_jugador_id
      AND t.de_user_id = v_uid
      AND t.hoyo IN (SELECT k::smallint FROM jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb)) k);
    -- "sin_conceder" (deshacer «Gana el hoyo») también deshace lo que ESTE teléfono dejó dado en tardíos: sin esto el
    -- −1 tardío quedaba vivo y, al usarlo, daba un hoyo que el anotador ya había deshecho (20261207100000).
    DELETE FROM public.ronda_libre_golpes_tardios t
    WHERE t.jugador_id = p_jugador_id
      AND t.de_user_id = v_uid
      AND t.golpes = -1
      AND t.hoyo IN (SELECT k::smallint FROM unnest(v_quitar) k);
    INSERT INTO public.ronda_libre_golpes_tardios (ronda_id, jugador_id, hoyo, golpes, de_user_id, turno)
    SELECT v_ronda_id, p_jugador_id, e.key::smallint, ((e.value #>> '{}')::numeric)::smallint, v_uid, p_turno
    FROM jsonb_each(COALESCE(v_golpes, '{}'::jsonb)) e
    WHERE (COALESCE(v_scores, '{}'::jsonb) -> e.key) IS DISTINCT FROM e.value;
    -- Sin RAISE: el teléfono viejo no reintenta. La clave no choca con las de hoyo ("1".."27").
    RETURN jsonb_build_object('anotador_desactivado', true);
  END IF;

  IF v_escritura = 'libre' AND NOT (
    v_is_service
    OR (v_uid IS NOT NULL AND (v_user_id IS NOT DISTINCT FROM v_uid OR public.puede_anotar_ronda(v_ronda_id)))
    -- Tarjeta de un invitado sin cuenta: cualquiera con el código la anota, salvo en la Timba y el Skins (hay plata
    -- en juego y los ids de los jugadores salen en /juego/publico): ahí solo quien anota la ronda (rama de arriba).
    -- Decisión de Juanjo 18-nov (Timba, 20261121120000); Skins desde 20261125100000.
    -- En una tarjeta de torneo con anotador no se llega acá: la compuerta ya decidió.
    OR (v_user_id IS NULL AND v_formato IS DISTINCT FROM 'personalizado' AND v_formato IS DISTINCT FROM 'skins')
  ) THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  IF p_seq IS NOT NULL AND p_dispositivo IS NOT NULL THEN
    INSERT INTO public.ronda_libre_scores_orden AS o (jugador_id, dispositivo, seq)
    VALUES (p_jugador_id, p_dispositivo, p_seq)
    ON CONFLICT (jugador_id, dispositivo) DO UPDATE SET seq = EXCLUDED.seq WHERE o.seq < EXCLUDED.seq;
    -- Ese dispositivo ya guardó una tarjeta más nueva: ésta no la pisa.
    IF NOT FOUND THEN
      RETURN COALESCE(v_scores, '{}'::jsonb);
    END IF;
  END IF;

  -- Golpes y X en la misma sentencia: la X borra los golpes de su hoyo y los golpes borran la X del suyo.
  -- "sin_conceder" quita la clave solo si vale CONCEDE (-1): unos golpes anotados no se borran nunca por acá.
  UPDATE public.ronda_libre_jugadores
  SET scores = ((COALESCE(scores, '{}'::jsonb) - v_x)
      - ARRAY(SELECT k FROM unnest(v_quitar) k WHERE COALESCE(scores, '{}'::jsonb) -> k = '-1'::jsonb))
      || COALESCE(v_golpes, '{}'::jsonb),
      fuera_del_hoyo = (fuera_del_hoyo - ARRAY(SELECT jsonb_object_keys(COALESCE(v_golpes, '{}'::jsonb))))
        || COALESCE((SELECT jsonb_object_agg(k, true) FROM unnest(v_x) k), '{}'::jsonb)
  WHERE id = p_jugador_id
  RETURNING scores INTO v_new_scores;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RONDA_FORBIDDEN' USING ERRCODE = 'P0003';
  END IF;

  RETURN v_new_scores;
END;
$function$;
CREATE OR REPLACE FUNCTION public.usuario_es_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin');
$function$;
CREATE OR REPLACE FUNCTION public.usuario_puede_crear_timba()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND (public.usuario_es_admin()
          OR EXISTS (SELECT 1 FROM public.timba_probadores t WHERE t.user_id = auth.uid()));
$function$;
CREATE OR REPLACE FUNCTION public.validate_score_delta(p_delta jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE
  k text;
  v jsonb;
  hole_num int;
  score_num numeric;
BEGIN
  IF p_delta IS NULL OR p_delta = '{}'::jsonb THEN
    RETURN;
  END IF;

  IF jsonb_typeof(p_delta) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DELTA' USING ERRCODE = 'P0004';
  END IF;

  FOR k, v IN SELECT * FROM jsonb_each(p_delta)
  LOOP
    -- Sólo la forma canónica: sin ceros a la izquierda, signos ni espacios.
    IF k !~ '^[1-9][0-9]?$' THEN
      RAISE EXCEPTION 'INVALID_DELTA: clave "%" no es un número de hoyo válido', k
        USING ERRCODE = 'P0004';
    END IF;
    hole_num := k::int;

    IF hole_num > 27 THEN
      RAISE EXCEPTION 'INVALID_DELTA: hoyo % fuera de rango 1-27', hole_num
        USING ERRCODE = 'P0004';
    END IF;

    IF jsonb_typeof(v) <> 'number' THEN
      RAISE EXCEPTION 'INVALID_DELTA: score del hoyo % no es un número', hole_num
        USING ERRCODE = 'P0004';
    END IF;

    score_num := (v#>>'{}')::numeric;
    IF score_num <> trunc(score_num) THEN
      RAISE EXCEPTION 'INVALID_DELTA: score % en hoyo % no es un número entero de golpes', score_num, hole_num
        USING ERRCODE = 'P0004';
    END IF;

    -- -1 = CONCEDE (src/golf/formats/match-play.ts): el "Conceder hoyo" del
    -- match play se guarda así. Rechazarlo hacía fallar el guardado de TODA la
    -- tarjeta (el delta va en lote). Espejo: CONCEDE en match-play.ts.
    IF score_num <> -1 AND (score_num < 1 OR score_num > 20) THEN
      RAISE EXCEPTION 'INVALID_DELTA: score % en hoyo % fuera de rango 1-20', score_num, hole_num
        USING ERRCODE = 'P0004';
    END IF;
  END LOOP;
END;
$function$;
-- ===== 6. constraints =====
alter table public."ai_usage" add constraint "ai_usage_pkey" PRIMARY KEY (id);
alter table public."analytics_events" add constraint "analytics_events_pkey" PRIMARY KEY (id);
alter table public."categories" add constraint "categories_gender_check" CHECK ((gender = ANY (ARRAY['M'::text, 'F'::text])));
alter table public."categories" add constraint "categories_pkey" PRIMARY KEY (id);
alter table public."cerebro_events" add constraint "cerebro_events_pkey" PRIMARY KEY (id);
alter table public."cerebro_weights" add constraint "cerebro_weights_current_weight_check" CHECK (((current_weight >= (0)::numeric) AND (current_weight <= (1)::numeric)));
alter table public."cerebro_weights" add constraint "cerebro_weights_parameter_type_check" CHECK ((parameter_type = ANY (ARRAY['block'::text, 'pattern'::text, 'source'::text, 'user_cluster'::text])));
alter table public."cerebro_weights" add constraint "cerebro_weights_parameter_type_parameter_key_user_cluster_i_key" UNIQUE (parameter_type, parameter_key, user_cluster_id);
alter table public."cerebro_weights" add constraint "cerebro_weights_pkey" PRIMARY KEY (id);
alter table public."cerebro_weights" add constraint "cerebro_weights_source_check" CHECK ((source = ANY (ARRAY['auto'::text, 'manual'::text, 'seed'::text])));
alter table public."coach_episodic_memory" add constraint "coach_episodic_memory_confidence_check" CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)));
alter table public."coach_episodic_memory" add constraint "coach_episodic_memory_pkey" PRIMARY KEY (id);
alter table public."coach_eval_traces" add constraint "coach_eval_traces_pkey" PRIMARY KEY (id);
alter table public."coach_events" add constraint "coach_events_pkey" PRIMARY KEY (id);
alter table public."coach_events" add constraint "coach_events_type_check" CHECK ((type = ANY (ARRAY['round_processed'::text, 'pattern_detected'::text, 'pattern_resolved'::text, 'plan_assigned'::text, 'plan_outcome'::text, 'plan_resolved'::text, 'plan_superseded'::text, 'plan_expired'::text, 'session_message'::text, 'tool_called'::text, 'context_built'::text, 'admin_override'::text, 'hallucination_check'::text, 'extractor_shadow'::text, 'hallucination_review'::text, 'plan_accepted_by_user'::text])));
alter table public."coach_plans" add constraint "coach_plans_assigned_by_check" CHECK ((assigned_by = ANY (ARRAY['tAIger'::text, 'admin'::text])));
alter table public."coach_plans" add constraint "coach_plans_pkey" PRIMARY KEY (id);
alter table public."coach_plans" add constraint "coach_plans_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'resolved'::text, 'expired'::text, 'superseded'::text, 'cancelled'::text])));
alter table public."coach_plans" add constraint "coach_plans_target_op_check" CHECK ((target_op = ANY (ARRAY['lte'::text, 'gte'::text, 'eq'::text])));
alter table public."collective_insights" add constraint "collective_insights_handicap_range_check" CHECK ((handicap_range = ANY (ARRAY['0-5'::text, '5-10'::text, '10-15'::text, '15-20'::text, '20-30'::text, '30+'::text])));
alter table public."collective_insights" add constraint "collective_insights_pkey" PRIMARY KEY (id);
alter table public."collective_insights" add constraint "uq_collective_insights_pattern_range" UNIQUE (pattern_type, handicap_range);
alter table public."cost_tracking" add constraint "cost_tracking_pkey" PRIMARY KEY (id);
alter table public."course_holes" add constraint "course_holes_course_recorrido_numero_key" UNIQUE (course_id, recorrido, numero);
alter table public."course_holes" add constraint "course_holes_numero_check" CHECK (((numero >= 1) AND (numero <= 18)));
alter table public."course_holes" add constraint "course_holes_par_check" CHECK ((par = ANY (ARRAY[3, 4, 5])));
alter table public."course_holes" add constraint "course_holes_pkey" PRIMARY KEY (id);
alter table public."course_holes" add constraint "course_holes_stroke_index_check" CHECK (((stroke_index >= 1) AND (stroke_index <= 18)));
alter table public."course_si_proposals" add constraint "course_si_proposals_pkey" PRIMARY KEY (id);
alter table public."course_si_proposals" add constraint "course_si_proposals_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
alter table public."course_tees" add constraint "course_tees_back_cr_range_check" CHECK (((back_course_rating IS NULL) OR ((back_course_rating >= (25)::numeric) AND (back_course_rating <= (45)::numeric))));
alter table public."course_tees" add constraint "course_tees_back_slope_range_check" CHECK (((back_slope_rating IS NULL) OR ((back_slope_rating >= 55) AND (back_slope_rating <= 155))));
alter table public."course_tees" add constraint "course_tees_course_id_nombre_key" UNIQUE (course_id, nombre);
alter table public."course_tees" add constraint "course_tees_front_cr_range_check" CHECK (((front_course_rating IS NULL) OR ((front_course_rating >= (25)::numeric) AND (front_course_rating <= (45)::numeric))));
alter table public."course_tees" add constraint "course_tees_front_slope_range_check" CHECK (((front_slope_rating IS NULL) OR ((front_slope_rating >= 55) AND (front_slope_rating <= 155))));
alter table public."course_tees" add constraint "course_tees_genero_check" CHECK ((genero = ANY (ARRAY['M'::text, 'F'::text, 'U'::text])));
alter table public."course_tees" add constraint "course_tees_pkey" PRIMARY KEY (id);
alter table public."course_tees" add constraint "course_tees_rating_range_check" CHECK (((rating IS NULL) OR ((rating >= (50)::numeric) AND (rating <= (85)::numeric))));
alter table public."course_tees" add constraint "course_tees_slope_range_check" CHECK (((slope IS NULL) OR ((slope >= 55) AND (slope <= 155))));
alter table public."courses" add constraint "courses_course_rating_range_check" CHECK (((course_rating IS NULL) OR ((course_rating >= (50)::numeric) AND (course_rating <= (85)::numeric))));
alter table public."courses" add constraint "courses_fedegolf_no_se_redirige" CHECK (((fuente IS DISTINCT FROM 'fedegolf'::text) OR (canonical_course_id IS NULL)));
alter table public."courses" add constraint "courses_par_total_range_check" CHECK (((par_total IS NULL) OR ((par_total >= 27) AND (par_total <= 78))));
alter table public."courses" add constraint "courses_pkey" PRIMARY KEY (id);
alter table public."courses" add constraint "courses_redirigida_inactiva" CHECK (((canonical_course_id IS NULL) OR (activa = false)));
alter table public."courses" add constraint "courses_slope_range_check" CHECK (((slope_rating IS NULL) OR ((slope_rating >= 55) AND (slope_rating <= 155))));
alter table public."courses" add constraint "courses_slope_rating_check" CHECK (((slope_rating >= 55) AND (slope_rating <= 155)));
alter table public."courses" add constraint "courses_tipo_recorrido_check" CHECK ((tipo_recorrido = ANY (ARRAY['9h'::text, '18h'::text, '27h'::text, '36h'::text])));
alter table public."dev_pendientes" add constraint "dev_pendientes_pkey" PRIMARY KEY (id);
alter table public."dev_pendientes" add constraint "dev_pendientes_prioridad_check" CHECK ((prioridad = ANY (ARRAY['alta'::text, 'media'::text, 'baja'::text])));
alter table public."e2e_runs" add constraint "e2e_runs_pkey" PRIMARY KEY (id);
alter table public."e2e_runs" add constraint "e2e_runs_size_check" CHECK ((octet_length((results)::text) < 1048576));
alter table public."e2e_runs" add constraint "e2e_runs_status_check" CHECK ((status = ANY (ARRAY['queued'::text, 'running'::text, 'passed'::text, 'failed'::text, 'error'::text, 'cancelled'::text, 'timeout'::text])));
alter table public."error_logs" add constraint "error_logs_level_check" CHECK ((level = ANY (ARRAY['info'::text, 'warn'::text, 'error'::text, 'fatal'::text])));
alter table public."error_logs" add constraint "error_logs_pkey" PRIMARY KEY (id);
alter table public."evaluation_runs" add constraint "evaluation_runs_pkey" PRIMARY KEY (id);
alter table public."external_priors_amateur_benchmarks" add constraint "external_priors_amateur_bench_source_id_handicap_bucket_met_key" UNIQUE (source_id, handicap_bucket, metric_key, percentile);
alter table public."external_priors_amateur_benchmarks" add constraint "external_priors_amateur_benchmarks_percentile_check" CHECK (((percentile >= 0) AND (percentile <= 100)));
alter table public."external_priors_amateur_benchmarks" add constraint "external_priors_amateur_benchmarks_pkey" PRIMARY KEY (id);
alter table public."external_priors_course_norms" add constraint "external_priors_course_norms_pkey" PRIMARY KEY (id);
alter table public."external_priors_course_norms" add constraint "external_priors_course_norms_source_id_course_external_id_key" UNIQUE (source_id, course_external_id);
alter table public."external_priors_handicap_dist" add constraint "external_priors_handicap_dist_pkey" PRIMARY KEY (id);
alter table public."external_priors_handicap_dist" add constraint "external_priors_handicap_dist_proportion_check" CHECK (((proportion >= (0)::numeric) AND (proportion <= (1)::numeric)));
alter table public."external_priors_handicap_dist" add constraint "external_priors_handicap_dist_source_id_region_gender_age_b_key" UNIQUE (source_id, region, gender, age_bucket, handicap_bin, year);
alter table public."fedegolf_credentials" add constraint "fedegolf_credentials_pkey" PRIMARY KEY (id);
alter table public."fedegolf_credentials" add constraint "fedegolf_credentials_user_id_key" UNIQUE (user_id);
alter table public."flights" add constraint "flights_pkey" PRIMARY KEY (id);
alter table public."garmin_connections" add constraint "garmin_connections_pkey" PRIMARY KEY (id);
alter table public."garmin_connections" add constraint "garmin_connections_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'expired'::text, 'revoked'::text])));
alter table public."garmin_connections" add constraint "garmin_connections_user_id_key" UNIQUE (user_id);
alter table public."golf_rules" add constraint "golf_rules_pkey" PRIMARY KEY (id);
alter table public."golf_rules" add constraint "golf_rules_rule_key_key" UNIQUE (rule_key);
alter table public."handicap_history" add constraint "handicap_history_pkey" PRIMARY KEY (id);
alter table public."handicap_history" add constraint "handicap_history_source_check" CHECK ((source = ANY (ARRAY['manual'::text, 'calculated'::text, 'garmin'::text])));
alter table public."historical_rounds" add constraint "historical_rounds_formato_check" CHECK ((formato_juego = ANY (ARRAY['stroke_play'::text, 'stableford'::text, 'match_play'::text, 'best_ball'::text, 'scramble'::text, 'foursome'::text, 'personalizado'::text])));
alter table public."historical_rounds" add constraint "historical_rounds_modo_check" CHECK ((modo_juego = ANY (ARRAY['gross'::text, 'neto'::text])));
alter table public."historical_rounds" add constraint "historical_rounds_pkey" PRIMARY KEY (id);
alter table public."hole_scores" add constraint "hole_scores_gross_score_range" CHECK (((gross_score IS NULL) OR ((gross_score >= 1) AND (gross_score <= 19))));
alter table public."hole_scores" add constraint "hole_scores_hole_number_check" CHECK (((hole_number >= 1) AND (hole_number <= 18)));
alter table public."hole_scores" add constraint "hole_scores_par_check" CHECK ((par = ANY (ARRAY[3, 4, 5])));
alter table public."hole_scores" add constraint "hole_scores_pkey" PRIMARY KEY (id);
alter table public."hole_scores" add constraint "hole_scores_round_id_hole_number_key" UNIQUE (round_id, hole_number);
alter table public."hole_scores" add constraint "hole_scores_source_check" CHECK ((source = ANY (ARRAY['manual_player'::text, 'manual_organizer'::text, 'garmin'::text, 'garmin_provisional'::text])));
alter table public."hole_scores" add constraint "hole_scores_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'loaded'::text, 'confirmed'::text, 'corrected'::text, 'provisional'::text])));
alter table public."hole_scores_orden" add constraint "hole_scores_orden_pkey" PRIMARY KEY (round_id, hole_number, dispositivo);
alter table public."import_jobs" add constraint "import_jobs_pkey" PRIMARY KEY (id);
alter table public."inbox_reports" add constraint "inbox_reports_pkey" PRIMARY KEY (id);
alter table public."inbox_reports" add constraint "inbox_reports_prioridad_check" CHECK ((prioridad = ANY (ARRAY['critico'::text, 'alto'::text, 'medio'::text, 'bajo'::text])));
alter table public."inbox_reports" add constraint "inbox_reports_status_check" CHECK ((status = ANY (ARRAY['nuevo'::text, 'triaged'::text, 'en_progreso'::text, 'resuelto'::text, 'descartado'::text, 'error'::text])));
alter table public."inbox_reports" add constraint "inbox_reports_telegram_message_id_telegram_chat_id_key" UNIQUE (telegram_message_id, telegram_chat_id);
alter table public."indice_historial" add constraint "indice_historial_fuente_check" CHECK ((fuente = ANY (ARRAY['manual'::text, 'fedegolf_sync'::text, 'import'::text])));
alter table public."indice_historial" add constraint "indice_historial_pkey" PRIMARY KEY (id);
alter table public."indice_historial" add constraint "indice_historial_user_id_fecha_fuente_key" UNIQUE (user_id, fecha, fuente);
alter table public."knowledge_chunks" add constraint "knowledge_chunks_pkey" PRIMARY KEY (id);
alter table public."knowledge_chunks" add constraint "knowledge_chunks_source_id_chunk_hash_key" UNIQUE (source_id, chunk_hash);
alter table public."knowledge_sources" add constraint "knowledge_sources_jurisdiction_check" CHECK ((jurisdiction = ANY (ARRAY['usga'::text, 'randa'::text, 'usga_committee'::text, 'whs_global'::text, 'fedegolf_chile'::text, 'external_prior'::text, 'coaching'::text])));
alter table public."knowledge_sources" add constraint "knowledge_sources_pkey" PRIMARY KEY (id);
alter table public."knowledge_sources" add constraint "knowledge_sources_slug_key" UNIQUE (slug);
alter table public."knowledge_sources" add constraint "knowledge_sources_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'ingesting'::text, 'ready'::text, 'stale'::text, 'error'::text, 'unavailable'::text])));
alter table public."llm_models" add constraint "llm_models_model_id_key" UNIQUE (model_id);
alter table public."llm_models" add constraint "llm_models_pkey" PRIMARY KEY (id);
alter table public."llm_models" add constraint "llm_models_role_check" CHECK ((role = ANY (ARRAY['primary_chat'::text, 'reasoning'::text, 'evaluator'::text, 'embedding'::text, 'rerank'::text])));
alter table public."llm_models" add constraint "llm_models_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'fallback'::text, 'deprecated'::text, 'retired'::text])));
alter table public."match_pairings" add constraint "match_pairings_pkey" PRIMARY KEY (id);
alter table public."match_pairings" add constraint "match_pairings_ronda_id_jugador_a_id_jugador_b_id_key" UNIQUE (ronda_id, jugador_a_id, jugador_b_id);
alter table public."notification_preferences" add constraint "notification_preferences_pkey" PRIMARY KEY (id);
alter table public."notification_preferences" add constraint "notification_preferences_user_id_key" UNIQUE (user_id);
alter table public."pattern_definitions" add constraint "pattern_definitions_formula_kind_check" CHECK ((formula_kind = ANY (ARRAY['aggregate'::text, 'intra_round'::text, 'cross_round'::text, 'multivariate'::text])));
alter table public."pattern_definitions" add constraint "pattern_definitions_pattern_key_key" UNIQUE (pattern_key);
alter table public."pattern_definitions" add constraint "pattern_definitions_pkey" PRIMARY KEY (id);
alter table public."pattern_definitions" add constraint "pattern_definitions_source_check" CHECK ((source = ANY (ARRAY['seed'::text, 'admin'::text, 'discovered'::text, 'imported'::text])));
alter table public."pattern_definitions" add constraint "pattern_definitions_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text, 'validating'::text])));
alter table public."pattern_observations" add constraint "pattern_observations_pattern_id_round_id_key" UNIQUE (pattern_id, round_id);
alter table public."pattern_observations" add constraint "pattern_observations_pkey" PRIMARY KEY (id);
alter table public."plan_outcomes" add constraint "plan_outcomes_compliance_check" CHECK ((compliance = ANY (ARRAY['full'::text, 'partial'::text, 'none'::text, 'unknown'::text])));
alter table public."plan_outcomes" add constraint "plan_outcomes_one_round_source" CHECK (((historical_round_id IS NOT NULL) OR (ronda_libre_id IS NOT NULL)));
alter table public."plan_outcomes" add constraint "plan_outcomes_pkey" PRIMARY KEY (id);
alter table public."player_patterns" add constraint "player_patterns_pkey" PRIMARY KEY (id);
alter table public."player_patterns" add constraint "player_patterns_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'improving'::text, 'resolved'::text])));
alter table public."player_patterns" add constraint "player_patterns_user_id_pattern_type_key" UNIQUE (user_id, pattern_type);
alter table public."player_psych_profile" add constraint "player_psych_profile_motivation_type_check" CHECK ((motivation_type = ANY (ARRAY['competitivo'::text, 'disfrute'::text, 'social'::text])));
alter table public."player_psych_profile" add constraint "player_psych_profile_pkey" PRIMARY KEY (id);
alter table public."player_psych_profile" add constraint "player_psych_profile_pressure_response_check" CHECK ((pressure_response = ANY (ARRAY['activacion'::text, 'paralisis'::text, 'mixto'::text])));
alter table public."player_psych_profile" add constraint "player_psych_profile_user_id_key" UNIQUE (user_id);
alter table public."players" add constraint "players_genero_check" CHECK ((genero = ANY (ARRAY['M'::text, 'F'::text])));
alter table public."players" add constraint "players_identity_check" CHECK ((((user_id IS NOT NULL) AND (pending_user_id IS NULL)) OR ((user_id IS NULL) AND (pending_user_id IS NOT NULL))));
alter table public."players" add constraint "players_pkey" PRIMARY KEY (id);
alter table public."players" add constraint "players_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'waitlist'::text, 'withdrawn'::text, 'disqualified'::text])));
alter table public."players" add constraint "players_tournament_id_user_id_key" UNIQUE (tournament_id, user_id);
alter table public."profiles" add constraint "profiles_pkey" PRIMARY KEY (id);
alter table public."profiles" add constraint "profiles_role_check" CHECK ((role = ANY (ARRAY['player'::text, 'organizer'::text, 'admin'::text])));
alter table public."push_subscriptions" add constraint "push_subscriptions_endpoint_key" UNIQUE (endpoint);
alter table public."push_subscriptions" add constraint "push_subscriptions_pkey" PRIMARY KEY (id);
alter table public."rag_query_log" add constraint "rag_query_log_pkey" PRIMARY KEY (id);
alter table public."rate_limit_hits" add constraint "rate_limit_hits_pkey" PRIMARY KEY (key);
alter table public."ronda_equipo_jugadores" add constraint "ronda_equipo_jugadores_equipo_id_jugador_id_key" UNIQUE (equipo_id, jugador_id);
alter table public."ronda_equipo_jugadores" add constraint "ronda_equipo_jugadores_pkey" PRIMARY KEY (id);
alter table public."ronda_equipos" add constraint "ronda_equipos_anotador_nombre_check" CHECK (((anotador_user_id IS NOT NULL) OR (anotador_nombre IS NULL)));
alter table public."ronda_equipos" add constraint "ronda_equipos_drive_jugadores_check" CHECK (((drive_jugadores IS NULL) OR (((cardinality(drive_jugadores) >= 1) AND (cardinality(drive_jugadores) <= 4)) AND (array_position(drive_jugadores, NULL::text) IS NULL))));
alter table public."ronda_equipos" add constraint "ronda_equipos_drives_check" CHECK ((jsonb_typeof(drives) = 'object'::text));
alter table public."ronda_equipos" add constraint "ronda_equipos_handicap_origen_check" CHECK ((handicap_origen = ANY (ARRAY['calculado'::text, 'club'::text, 'comite'::text])));
alter table public."ronda_equipos" add constraint "ronda_equipos_pkey" PRIMARY KEY (id);
alter table public."ronda_equipos_scores_orden" add constraint "ronda_equipos_scores_orden_pkey" PRIMARY KEY (equipo_id, dispositivo);
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_equipo_hoyo_key" UNIQUE (equipo_id, hoyo, de_user_id);
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_golpes_check" CHECK (((golpes = '-1'::integer) OR ((golpes >= 1) AND (golpes <= 20))));
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_hoyo_check" CHECK (((hoyo >= 1) AND (hoyo <= 27)));
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_jugador_hoyo_key" UNIQUE (jugador_id, hoyo, de_user_id);
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_pkey" PRIMARY KEY (id);
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_una_tarjeta_check" CHECK ((num_nonnulls(jugador_id, equipo_id) = 1));
alter table public."ronda_libre_juego_orden" add constraint "ronda_libre_juego_orden_pkey" PRIMARY KEY (ronda_id, clave, dispositivo);
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_fuera_del_hoyo_check" CHECK ((jsonb_typeof(fuera_del_hoyo) = 'object'::text));
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_pkey" PRIMARY KEY (id);
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_x_sin_golpes_check" CHECK (public.ronda_libre_x_sin_golpes(scores, fuera_del_hoyo));
alter table public."ronda_libre_primer_golpe" add constraint "ronda_libre_primer_golpe_pkey" PRIMARY KEY (ronda_id);
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_hoyo_check" CHECK (((hoyo >= 1) AND (hoyo <= 27)));
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_pkey" PRIMARY KEY (id);
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_puntito_id_check" CHECK (((char_length(puntito_id) >= 1) AND (char_length(puntito_id) <= 40)));
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_unica" UNIQUE (ronda_id, jugador_id, hoyo, puntito_id);
alter table public."ronda_libre_retiros" add constraint "ronda_libre_retiros_desde_hoyo_check" CHECK (((desde_hoyo >= 1) AND (desde_hoyo <= 27)));
alter table public."ronda_libre_retiros" add constraint "ronda_libre_retiros_pkey" PRIMARY KEY (jugador_id);
alter table public."ronda_libre_scores_orden" add constraint "ronda_libre_scores_orden_pkey" PRIMARY KEY (jugador_id, dispositivo);
alter table public."rondas_libres" add constraint "rondas_libres_codigo_key" UNIQUE (codigo);
alter table public."rondas_libres" add constraint "rondas_libres_drives_minimo_check" CHECK (((drives_minimo IS NULL) OR ((drives_minimo >= 1) AND (drives_minimo <= 18))));
alter table public."rondas_libres" add constraint "rondas_libres_estado_check" CHECK ((estado = ANY (ARRAY['en_curso'::text, 'finalizada'::text])));
alter table public."rondas_libres" add constraint "rondas_libres_formato_juego_check" CHECK ((formato_juego = ANY (ARRAY['stroke_play'::text, 'stableford'::text, 'match_play'::text, 'best_ball'::text, 'scramble'::text, 'foursome'::text, 'personalizado'::text, 'skins'::text])));
alter table public."rondas_libres" add constraint "rondas_libres_hcp_pct_check" CHECK (((hcp_pct >= 50) AND (hcp_pct <= 100)));
alter table public."rondas_libres" add constraint "rondas_libres_hoyo_inicio_check" CHECK (((hoyo_inicio >= 1) AND (hoyo_inicio <= 18)));
alter table public."rondas_libres" add constraint "rondas_libres_modo_juego_check" CHECK ((modo_juego = ANY (ARRAY['gross'::text, 'neto'::text])));
alter table public."rondas_libres" add constraint "rondas_libres_pkey" PRIMARY KEY (id);
alter table public."rondas_libres" add constraint "rondas_libres_reglas_juego_check" CHECK ((((reglas_juego IS NULL) OR (jsonb_typeof(reglas_juego) = 'object'::text)) AND ((formato_juego <> ALL (ARRAY['personalizado'::text, 'skins'::text])) OR (reglas_juego IS NOT NULL))));
alter table public."rondas_libres" add constraint "rondas_libres_stableford_points_check" CHECK (((stableford_points IS NULL) OR public.es_tabla_stableford_valida(stableford_points)));
alter table public."round_metrics" add constraint "delta_vs_target_consistency" CHECK ((((target_at_time IS NULL) AND (delta_vs_target_handicap IS NULL)) OR ((target_at_time IS NOT NULL) AND (delta_vs_target_handicap IS NOT NULL))));
alter table public."round_metrics" add constraint "round_metrics_pkey" PRIMARY KEY (id);
alter table public."round_metrics" add constraint "round_metrics_round_id_key" UNIQUE (round_id);
alter table public."round_watchers" add constraint "round_watchers_identity_chk" CHECK (((user_id IS NOT NULL) OR (push_subscription_id IS NOT NULL)));
alter table public."round_watchers" add constraint "round_watchers_pkey" PRIMARY KEY (id);
alter table public."round_watchers" add constraint "round_watchers_sub_ronda_key" UNIQUE (push_subscription_id, ronda_codigo);
alter table public."round_watchers" add constraint "round_watchers_user_id_ronda_codigo_key" UNIQUE (user_id, ronda_codigo);
alter table public."rounds" add constraint "rounds_pkey" PRIMARY KEY (id);
alter table public."rounds" add constraint "rounds_status_check" CHECK ((status = ANY (ARRAY['in_progress'::text, 'closed'::text, 'official'::text])));
alter table public."rounds" add constraint "rounds_tournament_player_round_key" UNIQUE (tournament_id, player_id, round_number);
alter table public."score_audit_log" add constraint "score_audit_log_pkey" PRIMARY KEY (id);
alter table public."taiger_feedback" add constraint "taiger_feedback_pkey" PRIMARY KEY (id);
alter table public."taiger_feedback" add constraint "taiger_feedback_rating_check" CHECK (((rating >= 1) AND (rating <= 5)));
alter table public."taiger_message_feedback" add constraint "taiger_message_feedback_message_key_check" CHECK (((char_length(message_key) >= 1) AND (char_length(message_key) <= 64)));
alter table public."taiger_message_feedback" add constraint "taiger_message_feedback_pkey" PRIMARY KEY (id);
alter table public."taiger_message_feedback" add constraint "taiger_message_feedback_vote_check" CHECK ((vote = ANY (ARRAY['-1'::integer, 1])));
alter table public."taiger_message_feedback" add constraint "uq_taiger_message_feedback_session_msg" UNIQUE (session_id, message_key);
alter table public."taiger_recommendations" add constraint "taiger_recommendations_category_check" CHECK ((category = ANY (ARRAY['technique'::text, 'mental'::text, 'practice'::text, 'strategy'::text])));
alter table public."taiger_recommendations" add constraint "taiger_recommendations_focus_area_check" CHECK ((focus_area = ANY (ARRAY['driving'::text, 'approach'::text, 'short_game'::text, 'putting'::text, 'mental'::text, 'course_management'::text])));
alter table public."taiger_recommendations" add constraint "taiger_recommendations_pkey" PRIMARY KEY (id);
alter table public."taiger_recommendations" add constraint "taiger_recommendations_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'improving'::text, 'resolved'::text, 'ineffective'::text])));
alter table public."taiger_sessions" add constraint "taiger_sessions_pkey" PRIMARY KEY (id);
alter table public."taiger_sessions" add constraint "taiger_sessions_rating_check" CHECK (((rating >= 1) AND (rating <= 5)));
alter table public."taiger_sessions" add constraint "taiger_sessions_session_type_check" CHECK ((session_type = ANY (ARRAY['continuous'::text, 'post_round'::text, 'weekly_plan'::text, 'pre_tournament'::text, 'onboarding'::text, 'free'::text])));
alter table public."timba_probadores" add constraint "timba_probadores_pkey" PRIMARY KEY (user_id);
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_distintos_check" CHECK ((torneo_primero <> torneo_segundo));
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_nombre_check" CHECK (((char_length(btrim(nombre)) >= 1) AND (char_length(btrim(nombre)) <= 80)));
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_pkey" PRIMARY KEY (id);
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_primero_key" UNIQUE (torneo_primero);
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_segundo_key" UNIQUE (torneo_segundo);
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_slug_check" CHECK (((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text) AND (char_length(slug) <= 90)));
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_slug_key" UNIQUE (slug);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_bye" CHECK (((decision IS DISTINCT FROM 'bye'::text) OR ((ronda = 1) AND ((player_a_id IS NULL) <> (player_b_id IS NULL)))));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_decidido_con_rival" CHECK (((decision IS NULL) OR (decision = 'bye'::text) OR ((player_a_id IS NOT NULL) AND (player_b_id IS NOT NULL))));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_decision_check" CHECK ((decision = ANY (ARRAY['jugado'::text, 'bye'::text, 'walkover'::text, 'retiro'::text, 'desempate'::text, 'comite'::text])));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_ganador_juega" CHECK (((ganador_player_id IS NULL) OR (NOT (ganador_player_id IS DISTINCT FROM player_a_id)) OR (NOT (ganador_player_id IS DISTINCT FROM player_b_id))));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_ganador_y_decision" CHECK (((ganador_player_id IS NULL) = (decision IS NULL)));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_group_id_key" UNIQUE (group_id);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_lugar_key" UNIQUE (tournament_id, ronda, posicion);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_no_contra_si_mismo" CHECK ((player_a_id <> player_b_id));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_pkey" PRIMARY KEY (id);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_posicion_en_el_cuadro" CHECK (((posicion >= 0) AND (posicion < (64 >> (ronda)::integer))));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_ronda_check" CHECK (((ronda >= 1) AND (ronda <= 6)));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_siembra_a" CHECK (((player_a_id IS NULL) = (siembra_a IS NULL)));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_siembra_a_check" CHECK (((siembra_a >= 1) AND (siembra_a <= 64)));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_siembra_b" CHECK (((player_b_id IS NULL) = (siembra_b IS NULL)));
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_siembra_b_check" CHECK (((siembra_b >= 1) AND (siembra_b <= 64)));
alter table public."tournament_draft_collaborators" add constraint "tournament_draft_collaborators_pkey" PRIMARY KEY (draft_id, user_id);
alter table public."tournament_draft_collaborators" add constraint "tournament_draft_collaborators_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'collaborator'::text])));
alter table public."tournament_draft_events" add constraint "tournament_draft_events_pkey" PRIMARY KEY (id);
alter table public."tournament_draft_events" add constraint "tournament_draft_events_source_check" CHECK ((source = ANY (ARRAY['manual'::text, 'ai'::text])));
alter table public."tournament_draft_share_tokens" add constraint "tournament_draft_share_tokens_pkey" PRIMARY KEY (token);
alter table public."tournament_drafts" add constraint "tournament_drafts_pkey" PRIMARY KEY (id);
alter table public."tournament_drafts" add constraint "tournament_drafts_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'creating'::text, 'created'::text, 'archived'::text])));
alter table public."tournament_group_players" add constraint "tournament_group_players_group_id_player_id_key" UNIQUE (group_id, player_id);
alter table public."tournament_group_players" add constraint "tournament_group_players_pkey" PRIMARY KEY (id);
alter table public."tournament_groups" add constraint "tournament_groups_handicap_comite_check" CHECK (((handicap_comite IS NULL) OR ((handicap_comite >= 0) AND (handicap_comite <= 36))));
alter table public."tournament_groups" add constraint "tournament_groups_pkey" PRIMARY KEY (id);
alter table public."tournament_groups" add constraint "tournament_groups_valor_en_copa_check" CHECK (((valor_en_copa >= 1) AND (valor_en_copa <= 3)));
alter table public."tournament_members" add constraint "tournament_members_pkey" PRIMARY KEY (tournament_id, user_id);
alter table public."tournament_members" add constraint "tournament_members_role_no_owner" CHECK ((role <> 'owner'::text));
alter table public."tournament_prizes" add constraint "tournament_prizes_kind_check" CHECK ((kind = ANY (ARRAY['gross'::text, 'neto'::text])));
alter table public."tournament_prizes" add constraint "tournament_prizes_pkey" PRIMARY KEY (id);
alter table public."tournament_roles" add constraint "tournament_roles_pkey" PRIMARY KEY (role);
alter table public."tournament_rounds" add constraint "tournament_rounds_hole_count_check" CHECK ((hole_count = ANY (ARRAY[9, 18])));
alter table public."tournament_rounds" add constraint "tournament_rounds_pkey" PRIMARY KEY (id);
alter table public."tournament_rounds" add constraint "tournament_rounds_round_number_check" CHECK ((round_number >= 2));
alter table public."tournament_rounds" add constraint "tournament_rounds_tournament_id_round_number_key" UNIQUE (tournament_id, round_number);
alter table public."tournament_templates" add constraint "tournament_templates_pkey" PRIMARY KEY (id);
alter table public."tournament_watchers" add constraint "tournament_watchers_identity_chk" CHECK ((num_nonnulls(user_id, push_subscription_id) = 1));
alter table public."tournament_watchers" add constraint "tournament_watchers_one_target_chk" CHECK ((num_nonnulls(player_id, group_id) <= 1));
alter table public."tournament_watchers" add constraint "tournament_watchers_pkey" PRIMARY KEY (id);
alter table public."tournament_watchers" add constraint "tournament_watchers_sub_target_key" UNIQUE (push_subscription_id, target);
alter table public."tournament_watchers" add constraint "tournament_watchers_user_target_key" UNIQUE (user_id, target);
alter table public."tournaments" add constraint "tournaments_bracket_mode_check" CHECK (((bracket_mode IS NULL) OR (bracket_mode = ANY (ARRAY['one_vs_one'::text, 'single_elimination'::text]))));
alter table public."tournaments" add constraint "tournaments_codigo_key" UNIQUE (codigo);
alter table public."tournaments" add constraint "tournaments_desempate_check" CHECK (((desempate IS NULL) OR (desempate = 'ultimos_hoyos'::text)));
alter table public."tournaments" add constraint "tournaments_first_tee_time_check" CHECK ((first_tee_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text));
alter table public."tournaments" add constraint "tournaments_format_check" CHECK ((format = ANY (ARRAY['stroke_play'::text, 'stableford'::text, 'match_play'::text, 'best_ball'::text, 'scramble'::text, 'foursome'::text])));
alter table public."tournaments" add constraint "tournaments_formato_juego_check" CHECK ((formato_juego = ANY (ARRAY['stroke_play'::text, 'stableford'::text, 'match_play'::text, 'best_ball'::text, 'scramble'::text, 'foursome'::text])));
alter table public."tournaments" add constraint "tournaments_hcp_calc_mode_check" CHECK ((hcp_calc_mode = ANY (ARRAY['raw'::text, 'whs'::text])));
alter table public."tournaments" add constraint "tournaments_hcp_pct_check" CHECK (((hcp_pct >= 50) AND (hcp_pct <= 100)));
alter table public."tournaments" add constraint "tournaments_hole_count_check" CHECK ((hole_count = ANY (ARRAY[9, 18])));
alter table public."tournaments" add constraint "tournaments_hoyo_inicio_check" CHECK ((hoyo_inicio = ANY (ARRAY[1, 10])));
alter table public."tournaments" add constraint "tournaments_modo_juego_check" CHECK ((modo_juego = ANY (ARRAY['gross'::text, 'neto'::text])));
alter table public."tournaments" add constraint "tournaments_pkey" PRIMARY KEY (id);
alter table public."tournaments" add constraint "tournaments_slope_rating_check" CHECK (((slope_rating >= 55) AND (slope_rating <= 155)));
alter table public."tournaments" add constraint "tournaments_slug_key" UNIQUE (slug);
alter table public."tournaments" add constraint "tournaments_stableford_points_check" CHECK (((stableford_points IS NULL) OR public.es_tabla_stableford_valida(stableford_points)));
alter table public."tournaments" add constraint "tournaments_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'open'::text, 'in_progress'::text, 'closed'::text, 'published'::text])));
alter table public."analytics_events" add constraint "analytics_events_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."categories" add constraint "categories_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."cerebro_events" add constraint "cerebro_events_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."coach_episodic_memory" add constraint "coach_episodic_memory_superseded_by_fkey" FOREIGN KEY (superseded_by) REFERENCES public.coach_episodic_memory(id);
alter table public."coach_episodic_memory" add constraint "coach_episodic_memory_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."coach_events" add constraint "coach_events_related_plan_id_fkey" FOREIGN KEY (related_plan_id) REFERENCES public.coach_plans(id) ON DELETE SET NULL;
alter table public."coach_events" add constraint "coach_events_related_session_id_fkey" FOREIGN KEY (related_session_id) REFERENCES public.taiger_sessions(id) ON DELETE SET NULL;
alter table public."coach_events" add constraint "coach_events_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."coach_plans" add constraint "coach_plans_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public.taiger_sessions(id) ON DELETE SET NULL;
alter table public."coach_plans" add constraint "coach_plans_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."cost_tracking" add constraint "cost_tracking_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."course_holes" add constraint "course_holes_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
alter table public."course_si_proposals" add constraint "course_si_proposals_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
alter table public."course_si_proposals" add constraint "course_si_proposals_proposed_by_fkey" FOREIGN KEY (proposed_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."course_tees" add constraint "course_tees_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
alter table public."courses" add constraint "courses_canonical_course_id_fkey" FOREIGN KEY (canonical_course_id) REFERENCES public.courses(id);
alter table public."courses" add constraint "courses_parent_id_fkey" FOREIGN KEY (parent_id) REFERENCES public.courses(id) ON DELETE SET NULL;
alter table public."e2e_runs" add constraint "e2e_runs_triggered_by_fkey" FOREIGN KEY (triggered_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."external_priors_amateur_benchmarks" add constraint "external_priors_amateur_benchmarks_source_id_fkey" FOREIGN KEY (source_id) REFERENCES public.knowledge_sources(id) ON DELETE CASCADE;
alter table public."external_priors_course_norms" add constraint "external_priors_course_norms_source_id_fkey" FOREIGN KEY (source_id) REFERENCES public.knowledge_sources(id) ON DELETE CASCADE;
alter table public."external_priors_handicap_dist" add constraint "external_priors_handicap_dist_source_id_fkey" FOREIGN KEY (source_id) REFERENCES public.knowledge_sources(id) ON DELETE CASCADE;
alter table public."fedegolf_credentials" add constraint "fedegolf_credentials_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."flights" add constraint "flights_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."garmin_connections" add constraint "garmin_connections_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."handicap_history" add constraint "handicap_history_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."historical_rounds" add constraint "historical_rounds_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;
alter table public."historical_rounds" add constraint "historical_rounds_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."hole_scores" add constraint "hole_scores_round_id_fkey" FOREIGN KEY (round_id) REFERENCES public.rounds(id) ON DELETE CASCADE;
alter table public."hole_scores_orden" add constraint "hole_scores_orden_round_id_fkey" FOREIGN KEY (round_id) REFERENCES public.rounds(id) ON DELETE CASCADE;
alter table public."import_jobs" add constraint "import_jobs_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."inbox_reports" add constraint "inbox_reports_reply_to_report_id_fkey" FOREIGN KEY (reply_to_report_id) REFERENCES public.inbox_reports(id) ON DELETE SET NULL;
alter table public."indice_historial" add constraint "indice_historial_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."knowledge_chunks" add constraint "knowledge_chunks_source_id_fkey" FOREIGN KEY (source_id) REFERENCES public.knowledge_sources(id) ON DELETE CASCADE;
alter table public."match_pairings" add constraint "match_pairings_jugador_a_id_fkey" FOREIGN KEY (jugador_a_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."match_pairings" add constraint "match_pairings_jugador_b_id_fkey" FOREIGN KEY (jugador_b_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."match_pairings" add constraint "match_pairings_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."notification_preferences" add constraint "notification_preferences_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."pattern_observations" add constraint "pattern_observations_pattern_id_fkey" FOREIGN KEY (pattern_id) REFERENCES public.pattern_definitions(id) ON DELETE CASCADE;
alter table public."pattern_observations" add constraint "pattern_observations_round_id_fkey" FOREIGN KEY (round_id) REFERENCES public.historical_rounds(id) ON DELETE CASCADE;
alter table public."pattern_observations" add constraint "pattern_observations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."plan_outcomes" add constraint "plan_outcomes_historical_round_id_fkey" FOREIGN KEY (historical_round_id) REFERENCES public.historical_rounds(id) ON DELETE SET NULL;
alter table public."plan_outcomes" add constraint "plan_outcomes_plan_id_fkey" FOREIGN KEY (plan_id) REFERENCES public.coach_plans(id) ON DELETE CASCADE;
alter table public."plan_outcomes" add constraint "plan_outcomes_ronda_libre_id_fkey" FOREIGN KEY (ronda_libre_id) REFERENCES public.rondas_libres(id) ON DELETE SET NULL;
alter table public."plan_outcomes" add constraint "plan_outcomes_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."player_patterns" add constraint "player_patterns_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."player_psych_profile" add constraint "player_psych_profile_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."players" add constraint "players_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.categories(id);
alter table public."players" add constraint "players_flight_id_fkey" FOREIGN KEY (flight_id) REFERENCES public.flights(id);
alter table public."players" add constraint "players_tee_id_fkey" FOREIGN KEY (tee_id) REFERENCES public.course_tees(id) ON DELETE SET NULL;
alter table public."players" add constraint "players_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."players" add constraint "players_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."profiles" add constraint "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."push_subscriptions" add constraint "push_subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."rag_query_log" add constraint "rag_query_log_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."ronda_equipo_jugadores" add constraint "ronda_equipo_jugadores_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.ronda_equipos(id) ON DELETE CASCADE;
alter table public."ronda_equipo_jugadores" add constraint "ronda_equipo_jugadores_jugador_id_fkey" FOREIGN KEY (jugador_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."ronda_equipos" add constraint "ronda_equipos_anotador_user_id_fkey" FOREIGN KEY (anotador_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."ronda_equipos" add constraint "ronda_equipos_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_equipos_scores_orden" add constraint "ronda_equipos_scores_orden_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.ronda_equipos(id) ON DELETE CASCADE;
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_de_user_id_fkey" FOREIGN KEY (de_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.ronda_equipos(id) ON DELETE CASCADE;
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_jugador_id_fkey" FOREIGN KEY (jugador_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."ronda_libre_golpes_tardios" add constraint "ronda_libre_golpes_tardios_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_juego_orden" add constraint "ronda_libre_juego_orden_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_perfil_sugerido_id_fkey" FOREIGN KEY (perfil_sugerido_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_jugadores" add constraint "ronda_libre_jugadores_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id);
alter table public."ronda_libre_primer_golpe" add constraint "ronda_libre_primer_golpe_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_jugador_id_fkey" FOREIGN KEY (jugador_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."ronda_libre_puntitos" add constraint "ronda_libre_puntitos_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_retiros" add constraint "ronda_libre_retiros_jugador_id_fkey" FOREIGN KEY (jugador_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."ronda_libre_retiros" add constraint "ronda_libre_retiros_ronda_id_fkey" FOREIGN KEY (ronda_id) REFERENCES public.rondas_libres(id) ON DELETE CASCADE;
alter table public."ronda_libre_scores_orden" add constraint "ronda_libre_scores_orden_jugador_id_fkey" FOREIGN KEY (jugador_id) REFERENCES public.ronda_libre_jugadores(id) ON DELETE CASCADE;
alter table public."rondas_libres" add constraint "rondas_libres_admin_user_id_fkey" FOREIGN KEY (admin_user_id) REFERENCES auth.users(id);
alter table public."rondas_libres" add constraint "rondas_libres_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id);
alter table public."rondas_libres" add constraint "rondas_libres_creador_id_fkey" FOREIGN KEY (creador_id) REFERENCES public.profiles(id);
alter table public."rondas_libres" add constraint "rondas_libres_si_course_id_fkey" FOREIGN KEY (si_course_id) REFERENCES public.courses(id);
alter table public."round_metrics" add constraint "round_metrics_round_id_fkey" FOREIGN KEY (round_id) REFERENCES public.historical_rounds(id) ON DELETE CASCADE;
alter table public."round_metrics" add constraint "round_metrics_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."round_watchers" add constraint "round_watchers_push_subscription_id_fkey" FOREIGN KEY (push_subscription_id) REFERENCES public.push_subscriptions(id) ON DELETE CASCADE;
alter table public."round_watchers" add constraint "round_watchers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."rounds" add constraint "rounds_player_id_fkey" FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;
alter table public."rounds" add constraint "rounds_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."score_audit_log" add constraint "score_audit_log_changed_by_fkey" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."score_audit_log" add constraint "score_audit_log_hole_score_id_fkey" FOREIGN KEY (hole_score_id) REFERENCES public.hole_scores(id) ON DELETE CASCADE;
alter table public."taiger_feedback" add constraint "taiger_feedback_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public.taiger_sessions(id) ON DELETE CASCADE;
alter table public."taiger_feedback" add constraint "taiger_feedback_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."taiger_message_feedback" add constraint "taiger_message_feedback_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public.taiger_sessions(id) ON DELETE CASCADE;
alter table public."taiger_message_feedback" add constraint "taiger_message_feedback_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."taiger_recommendations" add constraint "taiger_recommendations_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public.taiger_sessions(id) ON DELETE SET NULL;
alter table public."taiger_recommendations" add constraint "taiger_recommendations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."taiger_sessions" add constraint "taiger_sessions_ronda_libre_id_fkey" FOREIGN KEY (ronda_libre_id) REFERENCES public.rondas_libres(id);
alter table public."taiger_sessions" add constraint "taiger_sessions_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id);
alter table public."taiger_sessions" add constraint "taiger_sessions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."timba_probadores" add constraint "timba_probadores_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_organizer_id_fkey" FOREIGN KEY (organizer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_torneo_primero_fkey" FOREIGN KEY (torneo_primero) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."torneos_dos_formatos" add constraint "torneos_dos_formatos_torneo_segundo_fkey" FOREIGN KEY (torneo_segundo) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_decidido_por_fkey" FOREIGN KEY (decidido_por) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_ganador_player_id_fkey" FOREIGN KEY (ganador_player_id) REFERENCES public.players(id);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_group_id_fkey" FOREIGN KEY (group_id) REFERENCES public.tournament_groups(id) ON DELETE SET NULL;
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_player_a_id_fkey" FOREIGN KEY (player_a_id) REFERENCES public.players(id);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_player_b_id_fkey" FOREIGN KEY (player_b_id) REFERENCES public.players(id);
alter table public."tournament_bracket_matches" add constraint "tournament_bracket_matches_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_draft_collaborators" add constraint "tournament_draft_collaborators_added_by_fkey" FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_draft_collaborators" add constraint "tournament_draft_collaborators_draft_id_fkey" FOREIGN KEY (draft_id) REFERENCES public.tournament_drafts(id) ON DELETE CASCADE;
alter table public."tournament_draft_collaborators" add constraint "tournament_draft_collaborators_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_draft_events" add constraint "tournament_draft_events_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_draft_events" add constraint "tournament_draft_events_draft_id_fkey" FOREIGN KEY (draft_id) REFERENCES public.tournament_drafts(id) ON DELETE CASCADE;
alter table public."tournament_draft_share_tokens" add constraint "tournament_draft_share_tokens_consumed_by_fkey" FOREIGN KEY (consumed_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."tournament_draft_share_tokens" add constraint "tournament_draft_share_tokens_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_draft_share_tokens" add constraint "tournament_draft_share_tokens_draft_id_fkey" FOREIGN KEY (draft_id) REFERENCES public.tournament_drafts(id) ON DELETE CASCADE;
alter table public."tournament_drafts" add constraint "tournament_drafts_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_drafts" add constraint "tournament_drafts_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE SET NULL;
alter table public."tournament_group_players" add constraint "tournament_group_players_group_id_fkey" FOREIGN KEY (group_id) REFERENCES public.tournament_groups(id) ON DELETE CASCADE;
alter table public."tournament_group_players" add constraint "tournament_group_players_jugador_ronda_id_fkey" FOREIGN KEY (jugador_ronda_id) REFERENCES public.ronda_libre_jugadores(id);
alter table public."tournament_group_players" add constraint "tournament_group_players_player_id_fkey" FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;
alter table public."tournament_groups" add constraint "tournament_groups_anotador_user_id_fkey" FOREIGN KEY (anotador_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public."tournament_groups" add constraint "tournament_groups_ronda_libre_id_fkey" FOREIGN KEY (ronda_libre_id) REFERENCES public.rondas_libres(id);
alter table public."tournament_groups" add constraint "tournament_groups_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_members" add constraint "tournament_members_added_by_fkey" FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public."tournament_members" add constraint "tournament_members_role_fkey" FOREIGN KEY (role) REFERENCES public.tournament_roles(role);
alter table public."tournament_members" add constraint "tournament_members_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_members" add constraint "tournament_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_prizes" add constraint "tournament_prizes_awarded_to_fkey" FOREIGN KEY (awarded_to) REFERENCES public.players(id) ON DELETE SET NULL;
alter table public."tournament_prizes" add constraint "tournament_prizes_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE SET NULL;
alter table public."tournament_prizes" add constraint "tournament_prizes_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_rounds" add constraint "tournament_rounds_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE RESTRICT;
alter table public."tournament_rounds" add constraint "tournament_rounds_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_templates" add constraint "tournament_templates_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournament_watchers" add constraint "tournament_watchers_group_id_fkey" FOREIGN KEY (group_id) REFERENCES public.tournament_groups(id) ON DELETE CASCADE;
alter table public."tournament_watchers" add constraint "tournament_watchers_player_id_fkey" FOREIGN KEY (player_id) REFERENCES public.players(id) ON DELETE CASCADE;
alter table public."tournament_watchers" add constraint "tournament_watchers_push_subscription_id_fkey" FOREIGN KEY (push_subscription_id) REFERENCES public.push_subscriptions(id) ON DELETE CASCADE;
alter table public."tournament_watchers" add constraint "tournament_watchers_tournament_id_fkey" FOREIGN KEY (tournament_id) REFERENCES public.tournaments(id) ON DELETE CASCADE;
alter table public."tournament_watchers" add constraint "tournament_watchers_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."tournaments" add constraint "tournaments_course_id_fkey" FOREIGN KEY (course_id) REFERENCES public.courses(id);
alter table public."tournaments" add constraint "tournaments_organizer_id_fkey" FOREIGN KEY (organizer_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter sequence public."cerebro_events_id_seq" owned by public."cerebro_events"."id";
alter sequence public."coach_events_id_seq" owned by public."coach_events"."id";
alter sequence public."cost_tracking_id_seq" owned by public."cost_tracking"."id";
-- ===== 7. índices =====
CREATE INDEX categories_capitan_player_id_idx ON public.categories USING btree (capitan_player_id) WHERE (capitan_player_id IS NOT NULL);
CREATE INDEX coach_eval_traces_case_idx ON public.coach_eval_traces USING btree (case_id, created_at DESC);
CREATE INDEX coach_eval_traces_run_idx ON public.coach_eval_traces USING btree (run_id, created_at DESC);
CREATE UNIQUE INDEX coach_plans_one_active_per_user ON public.coach_plans USING btree (user_id) WHERE (status = 'active'::text);
CREATE INDEX e2e_runs_created_at_desc_idx ON public.e2e_runs USING btree (created_at DESC);
CREATE INDEX e2e_runs_status_created_idx ON public.e2e_runs USING btree (status, created_at DESC);
CREATE INDEX e2e_runs_status_idx ON public.e2e_runs USING btree (status);
CREATE INDEX e2e_runs_triggered_by_idx ON public.e2e_runs USING btree (triggered_by);
CREATE INDEX idx_ai_usage_created ON public.ai_usage USING btree (created_at DESC);
CREATE INDEX idx_ai_usage_problems ON public.ai_usage USING btree (created_at DESC) WHERE ((status <> 'ok'::text) OR (fallback_used = true));
CREATE INDEX idx_ai_usage_surface_created ON public.ai_usage USING btree (surface, created_at DESC);
CREATE INDEX idx_ai_usage_user_created ON public.ai_usage USING btree (user_id, created_at DESC);
CREATE INDEX idx_amateur_bench_lookup ON public.external_priors_amateur_benchmarks USING btree (handicap_bucket, metric_key, percentile);
CREATE INDEX idx_analytics_type_date ON public.analytics_events USING btree (event_type, created_at DESC);
CREATE INDEX idx_analytics_user ON public.analytics_events USING btree (user_id, created_at DESC);
CREATE INDEX idx_cerebro_events_type_time ON public.cerebro_events USING btree (event_type, created_at DESC);
CREATE INDEX idx_cerebro_events_user_time ON public.cerebro_events USING btree (user_id, created_at DESC);
CREATE INDEX idx_cerebro_weights_lookup ON public.cerebro_weights USING btree (parameter_type, parameter_key) WHERE (user_cluster_id IS NULL);
CREATE INDEX idx_coach_events_type ON public.coach_events USING btree (type, created_at DESC);
CREATE INDEX idx_coach_events_user_created ON public.coach_events USING btree (user_id, created_at DESC);
CREATE INDEX idx_coach_plans_pattern ON public.coach_plans USING btree (pattern_id);
CREATE INDEX idx_coach_plans_status ON public.coach_plans USING btree (status);
CREATE INDEX idx_coach_plans_user ON public.coach_plans USING btree (user_id);
CREATE INDEX idx_collective_insights_range ON public.collective_insights USING btree (handicap_range);
CREATE INDEX idx_cost_user_day ON public.cost_tracking USING btree (user_id, created_at);
CREATE INDEX idx_course_holes_course ON public.course_holes USING btree (course_id);
CREATE INDEX idx_course_tees_course ON public.course_tees USING btree (course_id);
CREATE INDEX idx_courses_ciudad ON public.courses USING btree (ciudad);
CREATE INDEX idx_courses_nombre_trgm ON public.courses USING gin (public.unaccent_immutable(lower(nombre)) public.gin_trgm_ops);
CREATE INDEX idx_courses_pais ON public.courses USING btree (pais);
CREATE INDEX idx_courses_parent ON public.courses USING btree (parent_id);
CREATE INDEX idx_courses_tipo ON public.courses USING btree (tipo_recorrido);
CREATE INDEX idx_episodic_user_active ON public.coach_episodic_memory USING btree (user_id, category) WHERE (superseded_by IS NULL);
CREATE INDEX idx_error_logs_created ON public.error_logs USING btree (created_at DESC);
CREATE INDEX idx_error_logs_resolved ON public.error_logs USING btree (resolved, created_at DESC);
CREATE INDEX idx_golf_rules_category ON public.golf_rules USING btree (category);
CREATE INDEX idx_golf_rules_key ON public.golf_rules USING btree (rule_key);
CREATE INDEX idx_handicap_dist_lookup ON public.external_priors_handicap_dist USING btree (region, gender, handicap_bin);
CREATE INDEX idx_historical_rounds_con_diferencial ON public.historical_rounds USING btree (user_id, played_at DESC) WHERE ((slope_rating IS NOT NULL) AND (course_rating IS NOT NULL));
CREATE INDEX idx_historical_rounds_course ON public.historical_rounds USING btree (course_id);
CREATE INDEX idx_historical_rounds_diferencial ON public.historical_rounds USING btree (user_id, diferencial) WHERE (diferencial IS NOT NULL);
CREATE INDEX idx_historical_rounds_formato ON public.historical_rounds USING btree (formato_juego);
CREATE INDEX idx_historical_rounds_user ON public.historical_rounds USING btree (user_id, played_at DESC);
CREATE INDEX idx_historical_rounds_user_played ON public.historical_rounds USING btree (user_id, played_at DESC);
CREATE INDEX idx_hole_scores_round ON public.hole_scores USING btree (round_id);
CREATE INDEX idx_import_jobs_user ON public.import_jobs USING btree (user_id);
CREATE INDEX idx_inbox_media_group ON public.inbox_reports USING btree (telegram_media_group_id, telegram_msg_date DESC) WHERE (telegram_media_group_id IS NOT NULL);
CREATE INDEX idx_inbox_msgid_chat ON public.inbox_reports USING btree (telegram_message_id, telegram_chat_id);
CREATE INDEX idx_inbox_status_nuevo ON public.inbox_reports USING btree (recibido_en DESC) WHERE (status = 'nuevo'::text);
CREATE INDEX idx_knowledge_chunks_block ON public.knowledge_chunks USING btree (block_key);
CREATE INDEX idx_knowledge_chunks_embedding ON public.knowledge_chunks USING ivfflat (embedding public.vector_cosine_ops) WITH (lists='100');
CREATE INDEX idx_knowledge_chunks_source ON public.knowledge_chunks USING btree (source_id);
CREATE INDEX idx_knowledge_chunks_tsv ON public.knowledge_chunks USING gin (tsv);
CREATE INDEX idx_knowledge_sources_block ON public.knowledge_sources USING btree (block_key);
CREATE INDEX idx_knowledge_sources_jurisdiction ON public.knowledge_sources USING btree (jurisdiction);
CREATE INDEX idx_knowledge_sources_status ON public.knowledge_sources USING btree (status);
CREATE INDEX idx_match_pairings_ronda ON public.match_pairings USING btree (ronda_id);
CREATE INDEX idx_pattern_obs_round ON public.pattern_observations USING btree (round_id);
CREATE INDEX idx_pattern_obs_user_key ON public.pattern_observations USING btree (user_id, pattern_key, computed_at DESC);
CREATE INDEX idx_plan_outcomes_plan ON public.plan_outcomes USING btree (plan_id);
CREATE INDEX idx_plan_outcomes_played ON public.plan_outcomes USING btree (played_at DESC);
CREATE INDEX idx_plan_outcomes_user ON public.plan_outcomes USING btree (user_id);
CREATE INDEX idx_player_patterns_user ON public.player_patterns USING btree (user_id);
CREATE INDEX idx_players_pending_user_id ON public.players USING btree (pending_user_id) WHERE (pending_user_id IS NOT NULL);
CREATE INDEX idx_players_tournament ON public.players USING btree (tournament_id);
CREATE INDEX idx_players_tournament_status ON public.players USING btree (tournament_id, status);
CREATE INDEX idx_profiles_email ON public.profiles USING btree (email);
CREATE INDEX idx_profiles_nivel ON public.profiles USING btree (nivel);
CREATE INDEX idx_push_sub_endpoint ON public.push_subscriptions USING btree (endpoint);
CREATE INDEX idx_push_sub_user ON public.push_subscriptions USING btree (user_id);
CREATE INDEX idx_rag_query_log_created ON public.rag_query_log USING btree (created_at DESC);
CREATE INDEX idx_rag_query_log_errors ON public.rag_query_log USING btree (error_code) WHERE (error_code IS NOT NULL);
CREATE INDEX idx_rag_query_log_user ON public.rag_query_log USING btree (user_id);
CREATE INDEX idx_ronda_equipo_jugadores_equipo ON public.ronda_equipo_jugadores USING btree (equipo_id);
CREATE INDEX idx_ronda_equipos_ronda ON public.ronda_equipos USING btree (ronda_id);
CREATE INDEX idx_ronda_libre_golpes_tardios_ronda ON public.ronda_libre_golpes_tardios USING btree (ronda_id);
CREATE INDEX idx_ronda_libre_jugadores_perfil_sugerido_id ON public.ronda_libre_jugadores USING btree (perfil_sugerido_id) WHERE (perfil_sugerido_id IS NOT NULL);
CREATE INDEX idx_ronda_libre_jugadores_ronda_id ON public.ronda_libre_jugadores USING btree (ronda_id);
CREATE INDEX idx_ronda_libre_jugadores_user_id ON public.ronda_libre_jugadores USING btree (user_id);
CREATE INDEX idx_ronda_libre_puntitos_jugador ON public.ronda_libre_puntitos USING btree (jugador_id);
CREATE INDEX idx_ronda_libre_puntitos_orden ON public.ronda_libre_puntitos USING btree (ronda_id, created_at, id);
CREATE INDEX idx_ronda_libre_retiros_ronda ON public.ronda_libre_retiros USING btree (ronda_id);
CREATE INDEX idx_rondas_libres_es_demo ON public.rondas_libres USING btree (codigo) WHERE (es_demo = true);
CREATE INDEX idx_rondas_libres_estado ON public.rondas_libres USING btree (estado);
CREATE INDEX idx_rondas_libres_estado_fecha ON public.rondas_libres USING btree (estado, fecha DESC);
CREATE INDEX idx_rondas_libres_fecha_desc ON public.rondas_libres USING btree (fecha DESC);
CREATE INDEX idx_rondas_libres_formato ON public.rondas_libres USING btree (formato_juego);
CREATE INDEX idx_round_metrics_user_time ON public.round_metrics USING btree (user_id, computed_at DESC);
CREATE INDEX idx_round_watchers_ronda ON public.round_watchers USING btree (ronda_codigo);
CREATE INDEX idx_round_watchers_sub ON public.round_watchers USING btree (push_subscription_id);
CREATE INDEX idx_round_watchers_user ON public.round_watchers USING btree (user_id);
CREATE INDEX idx_rounds_tournament ON public.rounds USING btree (tournament_id);
CREATE INDEX idx_taiger_feedback_session ON public.taiger_feedback USING btree (session_id);
CREATE INDEX idx_taiger_feedback_user ON public.taiger_feedback USING btree (user_id);
CREATE INDEX idx_taiger_message_feedback_session ON public.taiger_message_feedback USING btree (session_id);
CREATE INDEX idx_taiger_message_feedback_user ON public.taiger_message_feedback USING btree (user_id);
CREATE INDEX idx_taiger_recommendations_user ON public.taiger_recommendations USING btree (user_id, status);
CREATE INDEX idx_taiger_sessions_user ON public.taiger_sessions USING btree (user_id, created_at DESC);
CREATE INDEX idx_tdc_user ON public.tournament_draft_collaborators USING btree (user_id);
CREATE INDEX idx_tde_draft ON public.tournament_draft_events USING btree (draft_id, created_at);
CREATE INDEX idx_tdst_draft ON public.tournament_draft_share_tokens USING btree (draft_id);
CREATE INDEX idx_tdst_expires ON public.tournament_draft_share_tokens USING btree (expires_at) WHERE (consumed_at IS NULL);
CREATE INDEX idx_tournament_bracket_matches_tournament ON public.tournament_bracket_matches USING btree (tournament_id);
CREATE INDEX idx_tournament_drafts_owner ON public.tournament_drafts USING btree (owner_id);
CREATE INDEX idx_tournament_drafts_status ON public.tournament_drafts USING btree (status);
CREATE INDEX idx_tournament_drafts_updated ON public.tournament_drafts USING btree (updated_at);
CREATE INDEX idx_tournament_group_players_group ON public.tournament_group_players USING btree (group_id);
CREATE INDEX idx_tournament_groups_anotador ON public.tournament_groups USING btree (anotador_user_id) WHERE (anotador_user_id IS NOT NULL);
CREATE INDEX idx_tournament_groups_ronda_libre ON public.tournament_groups USING btree (ronda_libre_id) WHERE (ronda_libre_id IS NOT NULL);
CREATE INDEX idx_tournament_groups_tournament ON public.tournament_groups USING btree (tournament_id);
CREATE INDEX idx_tournament_rounds_course ON public.tournament_rounds USING btree (course_id);
CREATE INDEX idx_tournament_rounds_tournament ON public.tournament_rounds USING btree (tournament_id);
CREATE INDEX idx_tournament_watchers_group ON public.tournament_watchers USING btree (group_id) WHERE (group_id IS NOT NULL);
CREATE INDEX idx_tournament_watchers_player ON public.tournament_watchers USING btree (player_id) WHERE (player_id IS NOT NULL);
CREATE INDEX idx_tournament_watchers_tournament ON public.tournament_watchers USING btree (tournament_id);
CREATE INDEX idx_tournaments_codigo ON public.tournaments USING btree (codigo) WHERE (codigo IS NOT NULL);
CREATE INDEX idx_tournaments_course ON public.tournaments USING btree (course_id);
CREATE INDEX idx_tournaments_es_demo ON public.tournaments USING btree (slug) WHERE (es_demo = true);
CREATE INDEX idx_tournaments_formato ON public.tournaments USING btree (formato_juego);
CREATE INDEX idx_tournaments_organizer ON public.tournaments USING btree (organizer_id);
CREATE INDEX idx_tournaments_slug ON public.tournaments USING btree (slug);
CREATE INDEX idx_tp_tournament ON public.tournament_prizes USING btree (tournament_id);
CREATE INDEX players_tee_id_idx ON public.players USING btree (tee_id) WHERE (tee_id IS NOT NULL);
CREATE UNIQUE INDEX players_tournament_id_pending_user_id_key ON public.players USING btree (tournament_id, pending_user_id) WHERE (pending_user_id IS NOT NULL);
CREATE INDEX rate_limit_hits_reset_at_idx ON public.rate_limit_hits USING btree (reset_at);
CREATE UNIQUE INDEX ronda_equipos_un_equipo_por_anotador ON public.ronda_equipos USING btree (ronda_id, anotador_user_id) WHERE (anotador_user_id IS NOT NULL);
CREATE UNIQUE INDEX taiger_sessions_user_primary_unique ON public.taiger_sessions USING btree (user_id) WHERE (is_primary = true);
CREATE INDEX torneos_dos_formatos_organizer_idx ON public.torneos_dos_formatos USING btree (organizer_id);
CREATE INDEX tournament_members_user_id_idx ON public.tournament_members USING btree (user_id);
CREATE UNIQUE INDEX uq_course_tees_identity ON public.course_tees USING btree (course_id, lower(nombre), COALESCE(genero, ''::text));
CREATE UNIQUE INDEX uq_courses_fedegolf_natural ON public.courses USING btree (fedegolf_club_id, fedegolf_cancha_id);
CREATE UNIQUE INDEX uq_courses_user_added_nombre ON public.courses USING btree (lower(nombre)) WHERE (fuente = 'user_added'::text);
CREATE UNIQUE INDEX uq_historical_user_date_course_gross ON public.historical_rounds USING btree (user_id, played_at, course_id, total_gross) WHERE ((course_id IS NOT NULL) AND (NOT COALESCE(((metadata ? 'ronda_libre_jugador_id'::text) OR (metadata ? 'tournament_round_id'::text)), false)));
CREATE UNIQUE INDEX ux_historical_rounds_garmin_scorecard ON public.historical_rounds USING btree (user_id, garmin_scorecard_id) WHERE (garmin_scorecard_id IS NOT NULL);
CREATE UNIQUE INDEX ux_historical_rounds_ronda_libre_jugador ON public.historical_rounds USING btree (((metadata ->> 'ronda_libre_jugador_id'::text))) WHERE (metadata ? 'ronda_libre_jugador_id'::text);
CREATE UNIQUE INDEX ux_historical_rounds_tournament_round ON public.historical_rounds USING btree (((metadata ->> 'tournament_round_id'::text))) WHERE (metadata ? 'tournament_round_id'::text);
CREATE UNIQUE INDEX ux_historical_rounds_user_ticket ON public.historical_rounds USING btree (user_id, fedegolf_ticket);
-- ===== 8. triggers =====
drop trigger if exists "on_auth_user_created" on auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER capitan_de_equipo_guard BEFORE INSERT OR UPDATE OF capitan_player_id, tournament_id ON public.categories FOR EACH ROW EXECUTE FUNCTION public.capitan_de_equipo_guard();
CREATE TRIGGER trg_cerebro_weights_notify AFTER INSERT OR UPDATE ON public.cerebro_weights FOR EACH ROW EXECUTE FUNCTION public.notify_cerebro_weights_change();
CREATE TRIGGER update_courses_updated_at BEFORE UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER update_hole_scores_updated_at BEFORE UPDATE ON public.hole_scores FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER trg_knowledge_sources_updated_at BEFORE UPDATE ON public.knowledge_sources FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER aprobar_en_juego BEFORE UPDATE OF status, tournament_id ON public.players FOR EACH ROW EXECUTE FUNCTION public.aprobar_en_juego_guard();
CREATE TRIGGER grupos_fijos_inscrito BEFORE DELETE ON public.players FOR EACH ROW EXECUTE FUNCTION public.grupos_fijos_guard_inscrito();
CREATE TRIGGER trigger_log_role_change BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.log_role_change();
CREATE TRIGGER trigger_protect_last_admin BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_last_admin();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER ronda_equipos_anotador_guard BEFORE INSERT OR UPDATE OF anotador_user_id ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_anotador_guard();
CREATE TRIGGER ronda_equipos_anotador_nombre BEFORE INSERT OR UPDATE OF anotador_user_id, anotador_nombre ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_anotador_nombre();
CREATE TRIGGER ronda_equipos_drives_solo_por_rpc BEFORE UPDATE OF drives ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_drives_solo_por_rpc();
CREATE TRIGGER ronda_equipos_handicap_de_club_solo_por_rpc BEFORE UPDATE OF handicap_equipo, handicap_equipo_juego, handicap_origen ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_handicap_de_club_solo_por_rpc();
CREATE TRIGGER ronda_equipos_scores_de_su_anotador BEFORE UPDATE OF scores ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_scores_de_su_anotador();
CREATE TRIGGER ronda_equipos_terminado_guard BEFORE INSERT OR UPDATE OF terminado_at, scores ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.ronda_equipos_terminado_guard();
CREATE TRIGGER update_ronda_equipos_updated_at BEFORE UPDATE ON public.ronda_equipos FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER ronda_libre_jugadores_hcp_a_mano_vigente BEFORE UPDATE OF handicap ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.ronda_libre_jugadores_hcp_a_mano_vigente();
CREATE TRIGGER ronda_libre_jugadores_scores_por_la_tabla BEFORE INSERT OR UPDATE OF scores, ronda_id ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.ronda_libre_jugadores_scores_por_la_tabla();
CREATE TRIGGER skins_congelado_tras_el_primer_golpe BEFORE INSERT OR DELETE OR UPDATE OF id, handicap, tees, ronda_id, scores, fuera_del_hoyo ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.skins_congelado_jugador();
CREATE TRIGGER update_ronda_libre_jugadores_updated_at BEFORE UPDATE ON public.ronda_libre_jugadores FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER rondas_libres_anotador_solo_por_rpc BEFORE UPDATE OF admin_mode, admin_user_id, anotador_turno, anotadores_previos ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_anotador_solo_por_rpc();
CREATE TRIGGER rondas_libres_creador_solo_servidor BEFORE UPDATE OF creador_id ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_creador_solo_servidor();
CREATE TRIGGER rondas_libres_si_solo_servidor BEFORE INSERT OR UPDATE OF si_course_id ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_si_solo_servidor();
CREATE TRIGGER rondas_libres_stableford_solo_servidor BEFORE INSERT OR UPDATE OF stableford_points ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION public.rondas_libres_stableford_solo_servidor();
CREATE TRIGGER skins_congelado_tras_el_primer_golpe BEFORE INSERT OR UPDATE OF reglas_juego, hcp_pct, modo_juego, tees, course_id, recorridos, holes, hoyo_inicio, formato_juego ON public.rondas_libres FOR EACH ROW EXECUTE FUNCTION public.skins_congelado_ronda();
CREATE TRIGGER update_taiger_sessions_updated_at BEFORE UPDATE ON public.taiger_sessions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
CREATE TRIGGER torneos_dos_formatos_coherencia BEFORE INSERT OR UPDATE ON public.torneos_dos_formatos FOR EACH ROW EXECUTE FUNCTION public.torneos_dos_formatos_coherencia();
CREATE TRIGGER torneos_dos_formatos_unir_miembros AFTER INSERT OR UPDATE OF torneo_primero, torneo_segundo ON public.torneos_dos_formatos FOR EACH ROW EXECUTE FUNCTION public.torneos_dos_formatos_unir_miembros();
CREATE TRIGGER tournament_bracket_matches_guard BEFORE INSERT OR UPDATE ON public.tournament_bracket_matches FOR EACH ROW EXECUTE FUNCTION public.tournament_bracket_matches_guard();
CREATE TRIGGER tournament_drafts_publicacion_solo_servidor BEFORE INSERT OR UPDATE OF status, tournament_id, pending_tournament_id ON public.tournament_drafts FOR EACH ROW EXECUTE FUNCTION public.tournament_drafts_publicacion_solo_servidor();
CREATE TRIGGER trg_tournament_drafts_dueno_colaborador AFTER INSERT ON public.tournament_drafts FOR EACH ROW EXECUTE FUNCTION public.tournament_drafts_asegurar_dueno_colaborador();
CREATE TRIGGER trg_tournament_drafts_owner_change BEFORE UPDATE OF owner_id ON public.tournament_drafts FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_drafts_owner_change();
CREATE TRIGGER trg_tournament_drafts_updated_at BEFORE UPDATE ON public.tournament_drafts FOR EACH ROW EXECUTE FUNCTION public.touch_tournament_drafts_updated_at();
CREATE TRIGGER grupos_fijos_jugadores_de_grupo BEFORE INSERT OR DELETE OR UPDATE ON public.tournament_group_players FOR EACH ROW EXECUTE FUNCTION public.grupos_fijos_guard_jugadores_de_grupo();
CREATE TRIGGER tournament_group_players_tarjeta_solo_servidor BEFORE INSERT OR UPDATE OF jugador_ronda_id ON public.tournament_group_players FOR EACH ROW EXECUTE FUNCTION public.tournament_group_players_tarjeta_solo_servidor();
CREATE TRIGGER copa_valores_guard BEFORE INSERT OR UPDATE OF valor_en_copa, es_capitanes, tournament_id ON public.tournament_groups FOR EACH ROW EXECUTE FUNCTION public.copa_valores_guard();
CREATE TRIGGER grupos_fijos_grupo BEFORE DELETE OR UPDATE ON public.tournament_groups FOR EACH ROW EXECUTE FUNCTION public.grupos_fijos_guard_grupo();
CREATE TRIGGER tournament_groups_ronda_solo_por_servidor BEFORE INSERT OR UPDATE OF ronda_libre_id ON public.tournament_groups FOR EACH ROW EXECUTE FUNCTION public.tournament_groups_ronda_solo_por_servidor();
CREATE TRIGGER tournaments_organizer_id_solo_privilegiado BEFORE UPDATE OF organizer_id ON public.tournaments FOR EACH ROW EXECUTE FUNCTION public.tournaments_organizer_id_solo_privilegiado();
CREATE TRIGGER tournaments_stableford_fijo_en_juego BEFORE UPDATE OF stableford_points ON public.tournaments FOR EACH ROW EXECUTE FUNCTION public.tournaments_stableford_fijo_en_juego();
CREATE TRIGGER update_tournaments_updated_at BEFORE UPDATE ON public.tournaments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();
-- ===== 9. RLS =====
alter table public."ai_usage" enable row level security;
alter table public."analytics_events" enable row level security;
alter table public."categories" enable row level security;
alter table public."cerebro_events" enable row level security;
alter table public."cerebro_weights" enable row level security;
alter table public."coach_episodic_memory" enable row level security;
alter table public."coach_eval_traces" enable row level security;
alter table public."coach_events" enable row level security;
alter table public."coach_plans" enable row level security;
alter table public."collective_insights" enable row level security;
alter table public."cost_tracking" enable row level security;
alter table public."course_holes" enable row level security;
alter table public."course_si_proposals" enable row level security;
alter table public."course_tees" enable row level security;
alter table public."courses" enable row level security;
alter table public."dev_pendientes" enable row level security;
alter table public."e2e_runs" enable row level security;
alter table public."error_logs" enable row level security;
alter table public."evaluation_runs" enable row level security;
alter table public."external_priors_amateur_benchmarks" enable row level security;
alter table public."external_priors_course_norms" enable row level security;
alter table public."external_priors_handicap_dist" enable row level security;
alter table public."fedegolf_credentials" enable row level security;
alter table public."flights" enable row level security;
alter table public."garmin_connections" enable row level security;
alter table public."golf_rules" enable row level security;
alter table public."handicap_history" enable row level security;
alter table public."historical_rounds" enable row level security;
alter table public."hole_scores" enable row level security;
alter table public."hole_scores_orden" enable row level security;
alter table public."import_jobs" enable row level security;
alter table public."inbox_reports" enable row level security;
alter table public."indice_historial" enable row level security;
alter table public."knowledge_chunks" enable row level security;
alter table public."knowledge_sources" enable row level security;
alter table public."llm_models" enable row level security;
alter table public."match_pairings" enable row level security;
alter table public."notification_preferences" enable row level security;
alter table public."pattern_definitions" enable row level security;
alter table public."pattern_observations" enable row level security;
alter table public."plan_outcomes" enable row level security;
alter table public."player_patterns" enable row level security;
alter table public."player_psych_profile" enable row level security;
alter table public."players" enable row level security;
alter table public."profiles" enable row level security;
alter table public."push_subscriptions" enable row level security;
alter table public."rag_query_log" enable row level security;
alter table public."rate_limit_hits" enable row level security;
alter table public."ronda_equipo_jugadores" enable row level security;
alter table public."ronda_equipos" enable row level security;
alter table public."ronda_equipos_scores_orden" enable row level security;
alter table public."ronda_libre_golpes_tardios" enable row level security;
alter table public."ronda_libre_juego_orden" enable row level security;
alter table public."ronda_libre_jugadores" enable row level security;
alter table public."ronda_libre_primer_golpe" enable row level security;
alter table public."ronda_libre_puntitos" enable row level security;
alter table public."ronda_libre_retiros" enable row level security;
alter table public."ronda_libre_scores_orden" enable row level security;
alter table public."rondas_libres" enable row level security;
alter table public."round_metrics" enable row level security;
alter table public."round_watchers" enable row level security;
alter table public."rounds" enable row level security;
alter table public."score_audit_log" enable row level security;
alter table public."taiger_feedback" enable row level security;
alter table public."taiger_message_feedback" enable row level security;
alter table public."taiger_recommendations" enable row level security;
alter table public."taiger_sessions" enable row level security;
alter table public."timba_probadores" enable row level security;
alter table public."torneos_dos_formatos" enable row level security;
alter table public."tournament_bracket_matches" enable row level security;
alter table public."tournament_draft_collaborators" enable row level security;
alter table public."tournament_draft_events" enable row level security;
alter table public."tournament_draft_share_tokens" enable row level security;
alter table public."tournament_drafts" enable row level security;
alter table public."tournament_group_players" enable row level security;
alter table public."tournament_groups" enable row level security;
alter table public."tournament_members" enable row level security;
alter table public."tournament_prizes" enable row level security;
alter table public."tournament_roles" enable row level security;
alter table public."tournament_rounds" enable row level security;
alter table public."tournament_templates" enable row level security;
alter table public."tournament_watchers" enable row level security;
alter table public."tournaments" enable row level security;
do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname='storage'
    loop execute format('drop policy if exists %I on storage.%I', r.policyname, r.tablename); end loop;
end $$;
create policy "ai_usage_admin_read" on "public"."ai_usage" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "ai_usage_service_all" on "public"."ai_usage" as permissive for all to "service_role" using (true) with check (true);
create policy "admin_read_analytics" on "public"."analytics_events" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "analytics_insert_constrained" on "public"."analytics_events" as permissive for insert to public with check (((event_type IS NOT NULL) AND (length(event_type) > 0) AND (length(event_type) <= 100) AND ((session_id IS NULL) OR (length(session_id) <= 200)) AND ((device_type IS NULL) OR (length(device_type) <= 50)) AND ((event_data IS NULL) OR (length((event_data)::text) <= 5000))));
create policy "Categorias visibles" on "public"."categories" as permissive for select to public using (true);
create policy "Organizador gestiona categorias" on "public"."categories" as permissive for all to public using (public.has_tournament_permission(tournament_id, 'tournament.edit'::public.tournament_permission));
create policy "cerebro_events_insert_service" on "public"."cerebro_events" as permissive for insert to "service_role" with check (true);
create policy "cerebro_events_read_admin" on "public"."cerebro_events" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "cerebro_weights_read_public" on "public"."cerebro_weights" as permissive for select to public using (true);
create policy "cerebro_weights_write_admin" on "public"."cerebro_weights" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "episodic_owner_read" on "public"."coach_episodic_memory" as permissive for select to public using ((auth.uid() = user_id));
create policy "episodic_service_write" on "public"."coach_episodic_memory" as permissive for all to "service_role" using (true) with check (true);
create policy "coach_eval_traces_no_anon" on "public"."coach_eval_traces" as permissive for select to public using (false);
create policy "coach_events_select_admin" on "public"."coach_events" as permissive for select to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))));
create policy "coach_plans_insert_own" on "public"."coach_plans" as permissive for insert to public with check (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))));
create policy "coach_plans_select_own" on "public"."coach_plans" as permissive for select to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))));
create policy "coach_plans_update_own" on "public"."coach_plans" as permissive for update to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))));
create policy "Authenticated users can read collective insights" on "public"."collective_insights" as permissive for select to public using ((auth.role() = 'authenticated'::text));
create policy "authenticated_read_collective_insights" on "public"."collective_insights" as permissive for select to "authenticated" using (true);
create policy "service_role_manage_collective_insights" on "public"."collective_insights" as permissive for all to "service_role" using (true) with check (true);
create policy "cost_tracking_read_admin" on "public"."cost_tracking" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "Hoyos visibles publicamente" on "public"."course_holes" as permissive for select to public using (true);
create policy "Solo admin gestiona hoyos" on "public"."course_holes" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "own_si_proposals" on "public"."course_si_proposals" as permissive for all to public using ((auth.uid() = proposed_by));
create policy "course_tees_select_public" on "public"."course_tees" as permissive for select to public using (true);
create policy "course_tees_write_admin" on "public"."course_tees" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "Canchas visibles publicamente" on "public"."courses" as permissive for select to public using (true);
create policy "Solo admin crea canchas" on "public"."courses" as permissive for insert to public with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "admin_dev_pendientes" on "public"."dev_pendientes" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "e2e_runs_insert_admin" on "public"."e2e_runs" as permissive for insert to public with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "e2e_runs_select_admin" on "public"."e2e_runs" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "e2e_runs_update_admin" on "public"."e2e_runs" as permissive for update to public using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "error_logs_insert_constrained" on "public"."error_logs" as permissive for insert to "anon", "authenticated" with check (((message IS NOT NULL) AND (length(message) > 0) AND (length(message) <= 1000) AND (level IS NOT NULL) AND (level = ANY (ARRAY['error'::text, 'warn'::text, 'warning'::text, 'info'::text, 'debug'::text, 'fatal'::text])) AND ((source IS NULL) OR (length(source) <= 200)) AND ((page IS NULL) OR (length(page) <= 500)) AND ((metadata IS NULL) OR (length((metadata)::text) <= 5000))));
create policy "evaluation_runs_admin" on "public"."evaluation_runs" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "external_priors_amateur_benchmarks_public_read" on "public"."external_priors_amateur_benchmarks" as permissive for select to public using (true);
create policy "external_priors_amateur_benchmarks_service_write" on "public"."external_priors_amateur_benchmarks" as permissive for all to "service_role" using (true) with check (true);
create policy "external_priors_course_norms_public_read" on "public"."external_priors_course_norms" as permissive for select to public using (true);
create policy "external_priors_course_norms_service_write" on "public"."external_priors_course_norms" as permissive for all to "service_role" using (true) with check (true);
create policy "external_priors_handicap_dist_public_read" on "public"."external_priors_handicap_dist" as permissive for select to public using (true);
create policy "external_priors_handicap_dist_service_write" on "public"."external_priors_handicap_dist" as permissive for all to "service_role" using (true) with check (true);
create policy "Usuarios actualizan sus propias credenciales FedeGolf" on "public"."fedegolf_credentials" as permissive for update to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "Usuarios eliminan sus propias credenciales FedeGolf" on "public"."fedegolf_credentials" as permissive for delete to "authenticated" using ((auth.uid() = user_id));
create policy "Usuarios insertan sus propias credenciales FedeGolf" on "public"."fedegolf_credentials" as permissive for insert to "authenticated" with check ((auth.uid() = user_id));
create policy "Usuarios leen sus propias credenciales FedeGolf" on "public"."fedegolf_credentials" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "Flights visibles" on "public"."flights" as permissive for select to public using (true);
create policy "Organizador gestiona flights" on "public"."flights" as permissive for all to public using (public.has_tournament_permission(tournament_id, 'tournament.edit'::public.tournament_permission));
create policy "own_garmin" on "public"."garmin_connections" as permissive for all to public using ((auth.uid() = user_id));
create policy "Public read golf_rules" on "public"."golf_rules" as permissive for select to public using (true);
create policy "own_handicap" on "public"."handicap_history" as permissive for all to public using ((auth.uid() = user_id));
create policy "own_rounds" on "public"."historical_rounds" as permissive for all to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "public_rounds" on "public"."historical_rounds" as permissive for select to public using ((privacy = 'public'::text));
create policy "Scores visibles" on "public"."hole_scores" as permissive for select to public using (true);
create policy "import_jobs_insert_own" on "public"."import_jobs" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "import_jobs_select_own" on "public"."import_jobs" as permissive for select to public using ((auth.uid() = user_id));
create policy "import_jobs_update_own" on "public"."import_jobs" as permissive for update to public using ((auth.uid() = user_id));
create policy "Usuarios insertan su propio historial de índice" on "public"."indice_historial" as permissive for insert to "authenticated" with check ((auth.uid() = user_id));
create policy "Usuarios leen su propio historial de índice" on "public"."indice_historial" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "knowledge_chunks_service_write" on "public"."knowledge_chunks" as permissive for all to "service_role" using (true) with check (true);
create policy "knowledge_sources_service_write" on "public"."knowledge_sources" as permissive for all to "service_role" using (true) with check (true);
create policy "llm_models_write_admin" on "public"."llm_models" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text)))));
create policy "manage_match_pairings" on "public"."match_pairings" as permissive for all to public using (public.is_ronda_manager(ronda_id));
create policy "notif_prefs_all" on "public"."notification_preferences" as permissive for all to public using ((user_id = auth.uid()));
create policy "notif_prefs_insert" on "public"."notification_preferences" as permissive for insert to public with check ((user_id = auth.uid()));
create policy "pattern_definitions_read" on "public"."pattern_definitions" as permissive for select to "authenticated" using (true);
create policy "pattern_definitions_service_write" on "public"."pattern_definitions" as permissive for all to "service_role" using (true) with check (true);
create policy "pattern_obs_owner_read" on "public"."pattern_observations" as permissive for select to public using ((auth.uid() = user_id));
create policy "pattern_obs_service_write" on "public"."pattern_observations" as permissive for all to "service_role" using (true) with check (true);
create policy "plan_outcomes_select_own" on "public"."plan_outcomes" as permissive for select to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM public.profiles
  WHERE ((profiles.id = auth.uid()) AND (profiles.role = 'admin'::text))))));
create policy "own_patterns" on "public"."player_patterns" as permissive for all to public using ((auth.uid() = user_id));
create policy "own_psych" on "public"."player_psych_profile" as permissive for all to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "Inscripciones visibles" on "public"."players" as permissive for select to public using (true);
create policy "Organizador actualiza jugador" on "public"."players" as permissive for update to public using (public.has_tournament_permission(tournament_id, 'players.manage'::public.tournament_permission));
create policy "Organizador elimina jugador" on "public"."players" as permissive for delete to public using (public.has_tournament_permission(tournament_id, 'players.manage'::public.tournament_permission));
create policy "Organizador inscribe jugador" on "public"."players" as permissive for insert to public with check (public.has_tournament_permission(tournament_id, 'players.manage'::public.tournament_permission));
create policy "Profiles solo autenticados" on "public"."profiles" as permissive for select to "authenticated" using (true);
create policy "Usuario edita perfil" on "public"."profiles" as permissive for update to public using ((auth.uid() = id));
create policy "push_sub_delete_own" on "public"."push_subscriptions" as permissive for delete to "authenticated" using ((user_id = auth.uid()));
create policy "push_sub_insert" on "public"."push_subscriptions" as permissive for insert to "authenticated" with check ((user_id = auth.uid()));
create policy "push_sub_select_own" on "public"."push_subscriptions" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "push_sub_update_own" on "public"."push_subscriptions" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "rag_query_log_service_all" on "public"."rag_query_log" as permissive for all to "service_role" using (true) with check (true);
create policy "rag_query_log_user_read" on "public"."rag_query_log" as permissive for select to public using ((auth.uid() = user_id));
create policy "manage_ronda_equipo_jugadores" on "public"."ronda_equipo_jugadores" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.ronda_equipos e
  WHERE ((e.id = ronda_equipo_jugadores.equipo_id) AND public.is_ronda_manager(e.ronda_id)))));
create policy "read_ronda_equipo_jugadores" on "public"."ronda_equipo_jugadores" as permissive for select to public using (true);
create policy "manage_ronda_equipos" on "public"."ronda_equipos" as permissive for all to public using (public.is_ronda_manager(ronda_id));
create policy "read_ronda_equipos" on "public"."ronda_equipos" as permissive for select to public using (true);
create policy "gestionar_jugadores" on "public"."ronda_libre_jugadores" as permissive for all to public using (public.is_ronda_manager(ronda_id));
create policy "rlj_demo_readonly_delete" on "public"."ronda_libre_jugadores" as restrictive for delete to public using ((NOT (EXISTS ( SELECT 1
   FROM public.rondas_libres r
  WHERE ((r.id = ronda_libre_jugadores.ronda_id) AND (r.es_demo = true))))));
create policy "rlj_demo_readonly_update" on "public"."ronda_libre_jugadores" as restrictive for update to public using ((NOT (EXISTS ( SELECT 1
   FROM public.rondas_libres r
  WHERE ((r.id = ronda_libre_jugadores.ronda_id) AND (r.es_demo = true))))));
create policy "ver_jugadores" on "public"."ronda_libre_jugadores" as permissive for select to public using (true);
create policy "actualizar_ronda" on "public"."rondas_libres" as permissive for update to public using (public.is_ronda_manager(id));
create policy "crear_ronda" on "public"."rondas_libres" as permissive for insert to public with check ((auth.uid() = creador_id));
create policy "eliminar_ronda" on "public"."rondas_libres" as permissive for delete to "authenticated" using (public.is_ronda_manager(id));
create policy "rondas_libres_demo_readonly_delete" on "public"."rondas_libres" as restrictive for delete to public using ((es_demo = false));
create policy "rondas_libres_demo_readonly_update" on "public"."rondas_libres" as restrictive for update to public using ((es_demo = false)) with check ((es_demo = false));
create policy "rondas_libres_personalizado_solo_admin_insert" on "public"."rondas_libres" as restrictive for insert to public with check (((formato_juego <> ALL (ARRAY['personalizado'::text, 'skins'::text])) OR public.usuario_puede_crear_timba()));
create policy "rondas_libres_personalizado_solo_admin_update" on "public"."rondas_libres" as restrictive for update to public using (true) with check (((formato_juego <> ALL (ARRAY['personalizado'::text, 'skins'::text])) OR public.usuario_puede_crear_timba()));
create policy "ver_rondas" on "public"."rondas_libres" as permissive for select to public using (true);
create policy "round_metrics_owner_read" on "public"."round_metrics" as permissive for select to public using ((auth.uid() = user_id));
create policy "round_metrics_service_write" on "public"."round_metrics" as permissive for all to "service_role" using (true) with check (true);
create policy "watcher_delete_own" on "public"."round_watchers" as permissive for delete to "authenticated" using ((user_id = auth.uid()));
create policy "watcher_insert_own" on "public"."round_watchers" as permissive for insert to "authenticated" with check (((user_id = auth.uid()) AND (push_subscription_id IS NULL)));
create policy "watcher_select_own" on "public"."round_watchers" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "watcher_update_own" on "public"."round_watchers" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Rondas visibles" on "public"."rounds" as permissive for select to public using (true);
create policy "Audit visible" on "public"."score_audit_log" as permissive for select to public using ((auth.uid() = changed_by));
create policy "Sistema inserta audit" on "public"."score_audit_log" as permissive for insert to public with check ((auth.uid() = changed_by));
create policy "Users can insert own feedback" on "public"."taiger_feedback" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "Users can read own feedback" on "public"."taiger_feedback" as permissive for select to public using ((auth.uid() = user_id));
create policy "Users can delete own message feedback" on "public"."taiger_message_feedback" as permissive for delete to public using ((auth.uid() = user_id));
create policy "Users can insert own message feedback" on "public"."taiger_message_feedback" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "Users can read own message feedback" on "public"."taiger_message_feedback" as permissive for select to public using ((auth.uid() = user_id));
create policy "Users can update own message feedback" on "public"."taiger_message_feedback" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "Users can insert own recommendations" on "public"."taiger_recommendations" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "Users can read own recommendations" on "public"."taiger_recommendations" as permissive for select to public using ((auth.uid() = user_id));
create policy "Users can update own recommendations" on "public"."taiger_recommendations" as permissive for update to public using ((auth.uid() = user_id));
create policy "own_sessions" on "public"."taiger_sessions" as permissive for all to public using ((auth.uid() = user_id));
create policy "Dos formatos visibles con sus dos torneos" on "public"."torneos_dos_formatos" as permissive for select to public using (((EXISTS ( SELECT 1
   FROM public.tournaments t
  WHERE (t.id = torneos_dos_formatos.torneo_primero))) AND (EXISTS ( SELECT 1
   FROM public.tournaments t
  WHERE (t.id = torneos_dos_formatos.torneo_segundo)))));
create policy "Organizador borra sus dos formatos" on "public"."torneos_dos_formatos" as permissive for delete to public using ((public.has_tournament_permission(torneo_primero, 'tournament.edit'::public.tournament_permission) AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'::public.tournament_permission)));
create policy "Organizador crea sus dos formatos" on "public"."torneos_dos_formatos" as permissive for insert to public with check ((public.has_tournament_permission(torneo_primero, 'tournament.edit'::public.tournament_permission) AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'::public.tournament_permission)));
create policy "Organizador edita sus dos formatos" on "public"."torneos_dos_formatos" as permissive for update to public using ((public.has_tournament_permission(torneo_primero, 'tournament.edit'::public.tournament_permission) AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'::public.tournament_permission))) with check ((public.has_tournament_permission(torneo_primero, 'tournament.edit'::public.tournament_permission) AND public.has_tournament_permission(torneo_segundo, 'tournament.edit'::public.tournament_permission)));
create policy "Authenticated read tournament_bracket_matches" on "public"."tournament_bracket_matches" as permissive for select to "authenticated" using (true);
create policy "tdc_delete" on "public"."tournament_draft_collaborators" as permissive for delete to public using ((draft_id IN ( SELECT tournament_drafts.id
   FROM public.tournament_drafts
  WHERE (tournament_drafts.owner_id = auth.uid()))));
create policy "tdc_insert" on "public"."tournament_draft_collaborators" as permissive for insert to public with check ((draft_id IN ( SELECT tournament_drafts.id
   FROM public.tournament_drafts
  WHERE (tournament_drafts.owner_id = auth.uid()))));
create policy "tdc_select" on "public"."tournament_draft_collaborators" as permissive for select to public using (((user_id = auth.uid()) OR (draft_id IN ( SELECT tournament_drafts.id
   FROM public.tournament_drafts
  WHERE (tournament_drafts.owner_id = auth.uid())))));
create policy "tde_select" on "public"."tournament_draft_events" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM public.tournament_drafts d
  WHERE ((d.id = tournament_draft_events.draft_id) AND ((d.owner_id = auth.uid()) OR public.is_draft_collaborator(d.id, auth.uid()))))));
create policy "tdst_insert" on "public"."tournament_draft_share_tokens" as permissive for insert to public with check ((created_by = auth.uid()));
create policy "tdst_select" on "public"."tournament_draft_share_tokens" as permissive for select to public using (((created_by = auth.uid()) OR (draft_id IN ( SELECT tournament_drafts.id
   FROM public.tournament_drafts
  WHERE (tournament_drafts.owner_id = auth.uid())))));
create policy "tournament_drafts_delete" on "public"."tournament_drafts" as permissive for delete to public using ((owner_id = auth.uid()));
create policy "tournament_drafts_insert" on "public"."tournament_drafts" as permissive for insert to public with check ((owner_id = auth.uid()));
create policy "tournament_drafts_select" on "public"."tournament_drafts" as permissive for select to public using (((owner_id = auth.uid()) OR public.is_draft_collaborator(id, auth.uid())));
create policy "tournament_drafts_update" on "public"."tournament_drafts" as permissive for update to public using (((owner_id = auth.uid()) OR public.is_draft_collaborator(id, auth.uid())));
create policy "Organizer manage tournament_group_players" on "public"."tournament_group_players" as permissive for all to public using ((EXISTS ( SELECT 1
   FROM public.tournament_groups tg
  WHERE ((tg.id = tournament_group_players.group_id) AND public.has_tournament_permission(tg.tournament_id, 'groups.manage'::public.tournament_permission)))));
create policy "Public read tournament_group_players" on "public"."tournament_group_players" as permissive for select to public using (true);
create policy "Organizer manage tournament_groups" on "public"."tournament_groups" as permissive for all to public using (public.has_tournament_permission(tournament_id, 'groups.manage'::public.tournament_permission));
create policy "Public read tournament_groups" on "public"."tournament_groups" as permissive for select to public using (true);
create policy "Miembros visibles para el torneo" on "public"."tournament_members" as permissive for select to "authenticated" using (((user_id = auth.uid()) OR public.has_tournament_permission(tournament_id, 'tournament.view'::public.tournament_permission)));
create policy "tp_select" on "public"."tournament_prizes" as permissive for select to public using (((tournament_id = ANY (( SELECT public.tournament_ids_with_permission('tournament.view'::public.tournament_permission) AS tournament_ids_with_permission)::uuid[])) OR (tournament_id IN ( SELECT players.tournament_id
   FROM public.players
  WHERE (players.user_id = auth.uid())))));
create policy "Roles de torneo visibles" on "public"."tournament_roles" as permissive for select to "authenticated" using (true);
create policy "tournament_rounds_organizer_all" on "public"."tournament_rounds" as permissive for all to public using (public.has_tournament_permission(tournament_id, 'tournament.edit'::public.tournament_permission)) with check (public.has_tournament_permission(tournament_id, 'tournament.edit'::public.tournament_permission));
create policy "tournament_rounds_select" on "public"."tournament_rounds" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM public.tournaments t
  WHERE (t.id = tournament_rounds.tournament_id))));
create policy "tt_insert" on "public"."tournament_templates" as permissive for insert to public with check ((owner_id = auth.uid()));
create policy "tt_select" on "public"."tournament_templates" as permissive for select to public using ((is_global OR (owner_id = auth.uid())));
create policy "Organizador crea torneos" on "public"."tournaments" as permissive for insert to public with check ((auth.uid() = organizer_id));
create policy "Organizador edita torneos" on "public"."tournaments" as permissive for update to public using (public.has_tournament_permission(id, 'tournament.edit'::public.tournament_permission));
create policy "Organizador ve sus torneos" on "public"."tournaments" as permissive for select to public using (((( SELECT auth.uid() AS uid) = organizer_id) OR (id = ANY (( SELECT public.tournament_ids_with_permission('tournament.view'::public.tournament_permission) AS tournament_ids_with_permission)::uuid[]))));
create policy "Torneos publicos" on "public"."tournaments" as permissive for select to public using ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'closed'::text, 'published'::text])));
create policy "tournaments_demo_readonly_delete" on "public"."tournaments" as restrictive for delete to public using ((es_demo = false));
create policy "tournaments_demo_readonly_update" on "public"."tournaments" as restrictive for update to public using ((es_demo = false)) with check ((es_demo = false));
-- ===== 10. privilegios =====
revoke all on table public."ai_usage" from public, anon, authenticated, service_role, postgres;
revoke all on table public."analytics_events" from public, anon, authenticated, service_role, postgres;
revoke all on table public."categories" from public, anon, authenticated, service_role, postgres;
revoke all on table public."cerebro_events" from public, anon, authenticated, service_role, postgres;
revoke all on table public."cerebro_weights" from public, anon, authenticated, service_role, postgres;
revoke all on table public."coach_episodic_memory" from public, anon, authenticated, service_role, postgres;
revoke all on table public."coach_eval_traces" from public, anon, authenticated, service_role, postgres;
revoke all on table public."coach_events" from public, anon, authenticated, service_role, postgres;
revoke all on table public."coach_plans" from public, anon, authenticated, service_role, postgres;
revoke all on table public."collective_insights" from public, anon, authenticated, service_role, postgres;
revoke all on table public."cost_tracking" from public, anon, authenticated, service_role, postgres;
revoke all on table public."course_holes" from public, anon, authenticated, service_role, postgres;
revoke all on table public."course_si_proposals" from public, anon, authenticated, service_role, postgres;
revoke all on table public."course_tees" from public, anon, authenticated, service_role, postgres;
revoke all on table public."courses" from public, anon, authenticated, service_role, postgres;
revoke all on table public."dev_pendientes" from public, anon, authenticated, service_role, postgres;
revoke all on table public."e2e_runs" from public, anon, authenticated, service_role, postgres;
revoke all on table public."error_logs" from public, anon, authenticated, service_role, postgres;
revoke all on table public."evaluation_runs" from public, anon, authenticated, service_role, postgres;
revoke all on table public."external_priors_amateur_benchmarks" from public, anon, authenticated, service_role, postgres;
revoke all on table public."external_priors_course_norms" from public, anon, authenticated, service_role, postgres;
revoke all on table public."external_priors_handicap_dist" from public, anon, authenticated, service_role, postgres;
revoke all on table public."fedegolf_credentials" from public, anon, authenticated, service_role, postgres;
revoke all on table public."flights" from public, anon, authenticated, service_role, postgres;
revoke all on table public."garmin_connections" from public, anon, authenticated, service_role, postgres;
revoke all on table public."golf_rules" from public, anon, authenticated, service_role, postgres;
revoke all on table public."handicap_history" from public, anon, authenticated, service_role, postgres;
revoke all on table public."historical_rounds" from public, anon, authenticated, service_role, postgres;
revoke all on table public."hole_scores" from public, anon, authenticated, service_role, postgres;
revoke all on table public."hole_scores_orden" from public, anon, authenticated, service_role, postgres;
revoke all on table public."import_jobs" from public, anon, authenticated, service_role, postgres;
revoke all on table public."inbox_reports" from public, anon, authenticated, service_role, postgres;
revoke all on table public."indice_historial" from public, anon, authenticated, service_role, postgres;
revoke all on table public."knowledge_chunks" from public, anon, authenticated, service_role, postgres;
revoke all on table public."knowledge_sources" from public, anon, authenticated, service_role, postgres;
revoke all on table public."llm_models" from public, anon, authenticated, service_role, postgres;
revoke all on table public."match_pairings" from public, anon, authenticated, service_role, postgres;
revoke all on table public."notification_preferences" from public, anon, authenticated, service_role, postgres;
revoke all on table public."pattern_definitions" from public, anon, authenticated, service_role, postgres;
revoke all on table public."pattern_observations" from public, anon, authenticated, service_role, postgres;
revoke all on table public."plan_outcomes" from public, anon, authenticated, service_role, postgres;
revoke all on table public."player_patterns" from public, anon, authenticated, service_role, postgres;
revoke all on table public."player_psych_profile" from public, anon, authenticated, service_role, postgres;
revoke all on table public."players" from public, anon, authenticated, service_role, postgres;
revoke all on table public."profiles" from public, anon, authenticated, service_role, postgres;
revoke all on table public."push_subscriptions" from public, anon, authenticated, service_role, postgres;
revoke all on table public."rag_query_log" from public, anon, authenticated, service_role, postgres;
revoke all on table public."rate_limit_hits" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_equipo_jugadores" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_equipos" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_equipos_scores_orden" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_golpes_tardios" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_juego_orden" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_jugadores" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_primer_golpe" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_puntitos" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_retiros" from public, anon, authenticated, service_role, postgres;
revoke all on table public."ronda_libre_scores_orden" from public, anon, authenticated, service_role, postgres;
revoke all on table public."rondas_libres" from public, anon, authenticated, service_role, postgres;
revoke all on table public."round_metrics" from public, anon, authenticated, service_role, postgres;
revoke all on table public."round_watchers" from public, anon, authenticated, service_role, postgres;
revoke all on table public."rounds" from public, anon, authenticated, service_role, postgres;
revoke all on table public."score_audit_log" from public, anon, authenticated, service_role, postgres;
revoke all on table public."taiger_feedback" from public, anon, authenticated, service_role, postgres;
revoke all on table public."taiger_message_feedback" from public, anon, authenticated, service_role, postgres;
revoke all on table public."taiger_recommendations" from public, anon, authenticated, service_role, postgres;
revoke all on table public."taiger_sessions" from public, anon, authenticated, service_role, postgres;
revoke all on table public."timba_probadores" from public, anon, authenticated, service_role, postgres;
revoke all on table public."torneos_dos_formatos" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_bracket_matches" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_draft_collaborators" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_draft_events" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_draft_share_tokens" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_drafts" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_group_players" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_groups" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_members" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_prizes" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_roles" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_rounds" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_templates" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournament_watchers" from public, anon, authenticated, service_role, postgres;
revoke all on table public."tournaments" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."cerebro_events_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."coach_events_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."cost_tracking_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."external_priors_amateur_benchmarks_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."external_priors_course_norms_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."external_priors_handicap_dist_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on sequence public."pattern_observations_id_seq" from public, anon, authenticated, service_role, postgres;
revoke all on function public.add_tournament_member(uuid,uuid,text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.adjudicacion_automatica_en_contra(text,uuid,uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.adjudicar_con_la_tarjeta(uuid,uuid,text,text,uuid,text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.adjudicar_por_retiro(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.aprobar_en_juego_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.armar_llave(uuid,jsonb,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.asegurar_tarjeta_vigente(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.avanzar_llave(uuid,uuid,text,text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.backfill_handicap_de_inscripcion() from public, anon, authenticated, service_role, postgres;
revoke all on function public.bloquear_llave(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.borrar_grupo_en_juego(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.borrar_inscrito(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.calcular_indice_golfers(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.cambiar_anotador_de_grupo(uuid,uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.capitan_de_equipo_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.cleanup_old_e2e_runs() from public, anon, authenticated, service_role, postgres;
revoke all on function public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean) from public, anon, authenticated, service_role, postgres;
revoke all on function public.completar_enlace_del_cruce(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.copa_valores_bloqueados(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.copa_valores_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.course_name_canonical_ordered(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.course_name_canonical(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.course_name_tokens(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.crear_grupo_del_cruce(uuid,text,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.crear_grupo_en_juego(uuid,uuid,text,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.cruce_siguiente_en_juego(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.cupo_del_torneo_excedido(uuid,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.delete_tournament(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.desarmar_llave(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.descartar_ronda_libre(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.deshacer_adjudicacion_por_retiro(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.deshacer_avance_llave(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.deshacer_decision_del_cruce(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.deshacer_retiro(uuid,uuid[],integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.deshacer_tarjeta_del_cruce(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.editar_handicap_inscrito(uuid,numeric,numeric,boolean,numeric,jsonb,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.editar_jugadores_skins(uuid,jsonb,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.eliminar_cuenta(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.enroll_player(uuid,text,uuid,text,numeric,uuid,text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.equipo_excede_su_tope(uuid,integer,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.es_tabla_stableford_valida(jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.escribir_handicap_de_equipo_de_club(text,uuid,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.escritura_de_tarjeta_de_torneo(uuid,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.exec_sql(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.finalizar_ronda_libre(text,timestamp with time zone) from public, anon, authenticated, service_role, postgres;
revoke all on function public.golpes_tardios_del_torneo(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.grupos_fijos_guard_grupo() from public, anon, authenticated, service_role, postgres;
revoke all on function public.grupos_fijos_guard_inscrito() from public, anon, authenticated, service_role, postgres;
revoke all on function public.grupos_fijos_guard_jugadores_de_grupo() from public, anon, authenticated, service_role, postgres;
revoke all on function public.guard_tournament_drafts_owner_change() from public, anon, authenticated, service_role, postgres;
revoke all on function public.guardar_hole_score(jsonb,bigint,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.guardar_tarjeta_ronda_libre(jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role, postgres;
revoke all on function public.has_tournament_permission(uuid,public.tournament_permission) from public, anon, authenticated, service_role, postgres;
revoke all on function public.huella_de_la_tarjeta(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.indice_de_metadata(jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.is_draft_collaborator(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.is_ronda_manager(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.liberar_equipo_de_ronda(text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.log_role_change() from public, anon, authenticated, service_role, postgres;
revoke all on function public.marcar_drive_equipo(uuid,text,integer,smallint,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.marcar_puntito_ronda_libre(text,uuid,integer,text,boolean,bigint,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.marcar_retiro_ronda_libre(text,uuid,integer,bigint,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.merge_ronda_player_scores(uuid,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.notify_cerebro_weights_change() from public, anon, authenticated, service_role, postgres;
revoke all on function public.protect_last_admin() from public, anon, authenticated, service_role, postgres;
revoke all on function public.puede_anotar_ronda(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.rate_limit_hit(text,integer,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.reabrir_equipo_de_ronda(text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.reclamar_equipo_de_ronda(text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.remove_tournament_member(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.resolve_and_link_course(text,jsonb,real,text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean) from public, anon, authenticated, service_role, postgres;
revoke all on function public.restamp_round_metrics_target(uuid,numeric) from public, anon, authenticated, service_role, postgres;
revoke all on function public.rls_write_policies_audit() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_anotador_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_anotador_nombre() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_drives_solo_por_rpc() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_handicap_de_club_solo_por_rpc() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_scores_de_su_anotador() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_equipos_terminado_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_equipo_falta_handicap(text,text,numeric) from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_falta_handicap_de_club(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_jugadores_hcp_a_mano_vigente() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_jugadores_scores_por_la_tabla() from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_tarjeta_completa(jsonb,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_tarjeta_tiene_golpes(jsonb,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_tiene_golpes(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.ronda_libre_x_sin_golpes(jsonb,jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.rondas_libres_anotador_solo_por_rpc() from public, anon, authenticated, service_role, postgres;
revoke all on function public.rondas_libres_creador_solo_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.rondas_libres_si_solo_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.rondas_libres_stableford_solo_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.search_chunks_hybrid(public.vector,text,numeric,integer,text[],text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.skins_congelado_jugador() from public, anon, authenticated, service_role, postgres;
revoke all on function public.skins_congelado_ronda() from public, anon, authenticated, service_role, postgres;
revoke all on function public.skins_ronda_empezada(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.soltar_tarjeta_del_cruce(uuid,uuid,boolean) from public, anon, authenticated, service_role, postgres;
revoke all on function public.tarjeta_jugada(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.tarjeta_tiene_anotaciones(jsonb) from public, anon, authenticated, service_role, postgres;
revoke all on function public.terminar_equipo_de_ronda(text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.timba_registrar_secuencia(uuid,text,bigint,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.timba_ronda_para_escribir(text,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.torneo_con_grupos_fijos(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.torneos_dos_formatos_coherencia() from public, anon, authenticated, service_role, postgres;
revoke all on function public.torneos_dos_formatos_unir_miembros() from public, anon, authenticated, service_role, postgres;
revoke all on function public.touch_tournament_drafts_updated_at() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_access_of(uuid,uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_bracket_matches_guard() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_drafts_asegurar_dueno_colaborador() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_drafts_publicacion_solo_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_group_players_tarjeta_solo_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_groups_ronda_solo_por_servidor() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_ids_with_permission(public.tournament_permission) from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_member_cap() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournament_member_scope(uuid) from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournaments_organizer_id_solo_privilegiado() from public, anon, authenticated, service_role, postgres;
revoke all on function public.tournaments_stableford_fijo_en_juego() from public, anon, authenticated, service_role, postgres;
revoke all on function public.unaccent_immutable(text) from public, anon, authenticated, service_role, postgres;
revoke all on function public.update_updated_at() from public, anon, authenticated, service_role, postgres;
revoke all on function public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer) from public, anon, authenticated, service_role, postgres;
revoke all on function public.usuario_es_admin() from public, anon, authenticated, service_role, postgres;
revoke all on function public.usuario_puede_crear_timba() from public, anon, authenticated, service_role, postgres;
revoke all on function public.validate_score_delta(jsonb) from public, anon, authenticated, service_role, postgres;
grant DELETE, INSERT, SELECT, UPDATE on table public."ai_usage" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ai_usage" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ai_usage" to service_role;
grant INSERT on table public."analytics_events" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."analytics_events" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."analytics_events" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."analytics_events" to service_role;
grant SELECT on table public."categories" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."categories" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."categories" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."categories" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."cerebro_events" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cerebro_events" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cerebro_events" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."cerebro_events_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."cerebro_events_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."cerebro_events_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."cerebro_weights" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cerebro_weights" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cerebro_weights" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."coach_episodic_memory" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_episodic_memory" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_episodic_memory" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."coach_eval_traces" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_eval_traces" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_eval_traces" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."coach_events" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_events" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_events" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."coach_events_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."coach_events_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."coach_events_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."coach_plans" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_plans" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."coach_plans" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."collective_insights" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."collective_insights" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."collective_insights" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."cost_tracking" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cost_tracking" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."cost_tracking" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."cost_tracking_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."cost_tracking_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."cost_tracking_id_seq" to service_role;
grant SELECT on table public."course_holes" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."course_holes" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_holes" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_holes" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."course_si_proposals" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_si_proposals" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_si_proposals" to service_role;
grant SELECT on table public."course_tees" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."course_tees" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_tees" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."course_tees" to service_role;
grant SELECT on table public."courses" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."courses" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."courses" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."courses" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."dev_pendientes" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."dev_pendientes" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."dev_pendientes" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."e2e_runs" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."e2e_runs" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."e2e_runs" to service_role;
grant INSERT on table public."error_logs" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."error_logs" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."error_logs" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."error_logs" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."evaluation_runs" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."evaluation_runs" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."evaluation_runs" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."external_priors_amateur_benchmarks" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_amateur_benchmarks" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_amateur_benchmarks" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_amateur_benchmarks_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_amateur_benchmarks_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_amateur_benchmarks_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."external_priors_course_norms" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_course_norms" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_course_norms" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_course_norms_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_course_norms_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_course_norms_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."external_priors_handicap_dist" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_handicap_dist" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."external_priors_handicap_dist" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_handicap_dist_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_handicap_dist_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."external_priors_handicap_dist_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."fedegolf_credentials" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."fedegolf_credentials" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."fedegolf_credentials" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."flights" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."flights" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."flights" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."garmin_connections" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."garmin_connections" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."garmin_connections" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."golf_rules" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."golf_rules" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."golf_rules" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."handicap_history" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."handicap_history" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."handicap_history" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."historical_rounds" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."historical_rounds" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."historical_rounds" to service_role;
grant SELECT on table public."hole_scores" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."hole_scores" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."hole_scores" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."hole_scores_orden" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."hole_scores_orden" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."import_jobs" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."import_jobs" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."import_jobs" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."inbox_reports" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."inbox_reports" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."inbox_reports" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."indice_historial" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."indice_historial" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."indice_historial" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."knowledge_chunks" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."knowledge_chunks" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."knowledge_chunks" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."knowledge_sources" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."knowledge_sources" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."knowledge_sources" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."llm_models" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."llm_models" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."llm_models" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."match_pairings" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."match_pairings" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."match_pairings" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."notification_preferences" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."notification_preferences" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."notification_preferences" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."pattern_definitions" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."pattern_definitions" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."pattern_definitions" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."pattern_observations" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."pattern_observations" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."pattern_observations" to service_role;
grant SELECT, UPDATE, USAGE on sequence public."pattern_observations_id_seq" to authenticated;
grant SELECT, UPDATE, USAGE on sequence public."pattern_observations_id_seq" to postgres;
grant SELECT, UPDATE, USAGE on sequence public."pattern_observations_id_seq" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."plan_outcomes" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."plan_outcomes" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."plan_outcomes" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."player_patterns" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."player_patterns" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."player_patterns" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."player_psych_profile" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."player_psych_profile" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."player_psych_profile" to service_role;
grant DELETE, INSERT, UPDATE on table public."players" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."players" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."players" to service_role;
grant DELETE, INSERT on table public."profiles" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."profiles" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."profiles" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."push_subscriptions" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."push_subscriptions" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."push_subscriptions" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."rag_query_log" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rag_query_log" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rag_query_log" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rate_limit_hits" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rate_limit_hits" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."ronda_equipo_jugadores" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipo_jugadores" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipo_jugadores" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."ronda_equipos" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipos" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipos" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipos_scores_orden" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_equipos_scores_orden" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_golpes_tardios" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_golpes_tardios" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_juego_orden" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_juego_orden" to service_role;
grant DELETE on table public."ronda_libre_jugadores" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_jugadores" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_jugadores" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_primer_golpe" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_primer_golpe" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_puntitos" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_puntitos" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_retiros" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_retiros" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_scores_orden" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."ronda_libre_scores_orden" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."rondas_libres" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rondas_libres" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rondas_libres" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."round_metrics" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."round_metrics" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."round_metrics" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."round_watchers" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."round_watchers" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."round_watchers" to service_role;
grant SELECT on table public."rounds" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rounds" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."rounds" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."score_audit_log" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."score_audit_log" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."score_audit_log" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."taiger_feedback" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_feedback" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_feedback" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."taiger_message_feedback" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_message_feedback" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_message_feedback" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."taiger_recommendations" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_recommendations" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_recommendations" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."taiger_sessions" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_sessions" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."taiger_sessions" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."timba_probadores" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."timba_probadores" to service_role;
grant SELECT on table public."torneos_dos_formatos" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."torneos_dos_formatos" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."torneos_dos_formatos" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."torneos_dos_formatos" to service_role;
grant SELECT on table public."tournament_bracket_matches" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_bracket_matches" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_bracket_matches" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_draft_collaborators" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_collaborators" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_collaborators" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_draft_events" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_events" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_events" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_draft_share_tokens" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_share_tokens" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_draft_share_tokens" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_drafts" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_drafts" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_drafts" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_group_players" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_group_players" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_group_players" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_groups" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_groups" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_groups" to service_role;
grant SELECT on table public."tournament_members" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_members" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_members" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_prizes" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_prizes" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_prizes" to service_role;
grant SELECT on table public."tournament_roles" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_roles" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_roles" to service_role;
grant SELECT on table public."tournament_rounds" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_rounds" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_rounds" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_rounds" to service_role;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournament_templates" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_templates" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_templates" to service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_watchers" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournament_watchers" to service_role;
grant SELECT on table public."tournaments" to anon;
grant DELETE, INSERT, SELECT, UPDATE on table public."tournaments" to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournaments" to postgres;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on table public."tournaments" to service_role;
grant SELECT ("course_id", "course_name", "formato_juego", "holes_played", "id", "modo_juego", "par_per_hole", "played_at", "privacy", "scores", "tee_color", "total_gross", "user_id") on table public."historical_rounds" to anon;
grant SELECT ("fairway_hit", "gir", "gross_score", "hole_number", "id", "net_score", "par", "points", "putts", "round_id") on table public."hole_scores" to anon;
grant SELECT ("category_id", "created_at", "genero", "handicap_at_registration", "id", "player_name", "status", "status_reason", "tee_id", "tournament_id", "user_id") on table public."players" to anon;
grant SELECT ("category_id", "created_at", "flight_id", "genero", "handicap_at_registration", "id", "player_name", "status", "status_changed_at", "status_reason", "tee_id", "tees", "tournament_id", "user_id") on table public."players" to authenticated;
grant SELECT ("analysis_level", "avatar_url", "cerebro_v3_enabled", "coach_access_enabled", "cpi_score", "cpi_status", "cpi_trend", "cpi_updated_at", "created_at", "default_tee_color", "founding_member_at", "genero", "golf_goals", "id", "indice", "indice_golfers", "indice_golfers_updated_at", "is_founding_member", "name", "nivel", "nivel_expires_at", "nivel_updated_at", "patterns_need_recalc", "role", "subscription_status", "subscription_tier", "target_deadline", "target_handicap", "target_set_at", "trial_ends_at", "trial_rounds_remaining", "updated_at") on table public."profiles" to authenticated;
grant UPDATE ("analysis_level", "avatar_url", "default_tee_color", "fecha_nacimiento", "genero", "golf_goals", "indice", "name", "nivel", "nivel_expires_at", "nivel_updated_at", "patterns_need_recalc", "target_deadline", "target_handicap", "target_set_at", "updated_at") on table public."profiles" to authenticated;
grant SELECT ("avatar_url", "id", "indice", "indice_golfers", "name", "nivel") on table public."profiles" to anon;
grant SELECT ("equipo_id", "jugador_id", "orden") on table public."ronda_equipo_jugadores" to anon;
grant SELECT ("created_at", "drive_jugadores", "drives", "handicap_equipo", "handicap_equipo_juego", "handicap_origen", "id", "nombre", "ronda_id", "scores") on table public."ronda_equipos" to anon;
grant INSERT ("created_at", "handicap", "handicap_de_inscripcion", "hcp_a_mano", "id", "indice_propio", "is_guest", "nombre", "nombre_invitado", "pending_user_id", "perfil_sugerido_id", "ronda_id", "scores", "tarjeta_aceptada", "tees", "telefono_invitado", "updated_at", "user_id") on table public."ronda_libre_jugadores" to authenticated;
grant SELECT ("created_at", "fuera_del_hoyo", "handicap", "handicap_de_inscripcion", "hcp_a_mano", "id", "indice_propio", "is_guest", "nombre", "nombre_invitado", "pending_user_id", "ronda_id", "scores", "tarjeta_aceptada", "tees", "user_id") on table public."ronda_libre_jugadores" to authenticated;
grant UPDATE ("created_at", "handicap", "handicap_de_inscripcion", "id", "is_guest", "nombre", "nombre_invitado", "pending_user_id", "perfil_sugerido_id", "ronda_id", "scores", "tarjeta_aceptada", "tees", "telefono_invitado", "updated_at", "user_id") on table public."ronda_libre_jugadores" to authenticated;
grant SELECT ("fuera_del_hoyo", "handicap", "handicap_de_inscripcion", "id", "nombre", "ronda_id", "scores", "tees", "user_id") on table public."ronda_libre_jugadores" to anon;
grant SELECT ("admin_mode", "admin_user_id", "codigo", "course_id", "course_name", "creador_id", "created_at", "drives_minimo", "es_demo", "estado", "fecha", "formato_juego", "hcp_pct", "holes", "hoyo_inicio", "id", "modo_juego", "recorridos", "si_course_id", "stableford_points", "tees") on table public."rondas_libres" to anon;
grant SELECT ("closed_at", "id", "player_id", "round_number", "status", "total_gross", "total_net", "total_points", "tournament_id") on table public."rounds" to anon;
grant SELECT ("group_id", "id", "jugador_ronda_id", "player_id") on table public."tournament_group_players" to anon;
grant SELECT ("es_capitanes", "id", "name", "ronda_libre_id", "sort_order", "tee_time", "tournament_id", "valor_en_copa") on table public."tournament_groups" to anon;
grant EXECUTE on function public.add_tournament_member(uuid,uuid,text) to authenticated;
grant EXECUTE on function public.add_tournament_member(uuid,uuid,text) to postgres;
grant EXECUTE on function public.add_tournament_member(uuid,uuid,text) to service_role;
grant EXECUTE on function public.adjudicacion_automatica_en_contra(text,uuid,uuid,uuid) to postgres;
grant EXECUTE on function public.adjudicar_con_la_tarjeta(uuid,uuid,text,text,uuid,text,uuid) to postgres;
grant EXECUTE on function public.adjudicar_con_la_tarjeta(uuid,uuid,text,text,uuid,text,uuid) to service_role;
grant EXECUTE on function public.adjudicar_por_retiro(uuid,uuid) to postgres;
grant EXECUTE on function public.adjudicar_por_retiro(uuid,uuid) to service_role;
grant EXECUTE on function public.aprobar_en_juego_guard() to postgres;
grant EXECUTE on function public.armar_llave(uuid,jsonb,jsonb) to postgres;
grant EXECUTE on function public.armar_llave(uuid,jsonb,jsonb) to service_role;
grant EXECUTE on function public.asegurar_tarjeta_vigente(uuid,uuid) to postgres;
grant EXECUTE on function public.asegurar_tarjeta_vigente(uuid,uuid) to service_role;
grant EXECUTE on function public.avanzar_llave(uuid,uuid,text,text,uuid) to postgres;
grant EXECUTE on function public.avanzar_llave(uuid,uuid,text,text,uuid) to service_role;
grant EXECUTE on function public.backfill_handicap_de_inscripcion() to postgres;
grant EXECUTE on function public.bloquear_llave(uuid) to postgres;
grant EXECUTE on function public.bloquear_llave(uuid) to service_role;
grant EXECUTE on function public.borrar_grupo_en_juego(uuid,uuid) to postgres;
grant EXECUTE on function public.borrar_grupo_en_juego(uuid,uuid) to service_role;
grant EXECUTE on function public.borrar_inscrito(uuid,uuid) to postgres;
grant EXECUTE on function public.borrar_inscrito(uuid,uuid) to service_role;
grant EXECUTE on function public.calcular_indice_golfers(uuid) to authenticated;
grant EXECUTE on function public.calcular_indice_golfers(uuid) to postgres;
grant EXECUTE on function public.calcular_indice_golfers(uuid) to service_role;
grant EXECUTE on function public.cambiar_anotador_de_grupo(uuid,uuid,uuid) to authenticated;
grant EXECUTE on function public.cambiar_anotador_de_grupo(uuid,uuid,uuid) to postgres;
grant EXECUTE on function public.cambiar_anotador_de_grupo(uuid,uuid,uuid) to service_role;
grant EXECUTE on function public.capitan_de_equipo_guard() to postgres;
grant EXECUTE on function public.capitan_de_equipo_guard() to service_role;
grant EXECUTE on function public.cleanup_old_e2e_runs() to postgres;
grant EXECUTE on function public.cleanup_old_e2e_runs() to service_role;
grant EXECUTE on function public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean) to postgres;
grant EXECUTE on function public.colocar_inscrito_en_grupo(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,boolean) to service_role;
grant EXECUTE on function public.completar_enlace_del_cruce(uuid,uuid) to postgres;
grant EXECUTE on function public.completar_enlace_del_cruce(uuid,uuid) to service_role;
grant EXECUTE on function public.copa_valores_bloqueados(uuid) to authenticated;
grant EXECUTE on function public.copa_valores_bloqueados(uuid) to postgres;
grant EXECUTE on function public.copa_valores_bloqueados(uuid) to service_role;
grant EXECUTE on function public.copa_valores_guard() to postgres;
grant EXECUTE on function public.copa_valores_guard() to service_role;
grant EXECUTE on function public.course_name_canonical_ordered(text) to anon;
grant EXECUTE on function public.course_name_canonical_ordered(text) to authenticated;
grant EXECUTE on function public.course_name_canonical_ordered(text) to postgres;
grant EXECUTE on function public.course_name_canonical_ordered(text) to public;
grant EXECUTE on function public.course_name_canonical_ordered(text) to service_role;
grant EXECUTE on function public.course_name_canonical(text) to anon;
grant EXECUTE on function public.course_name_canonical(text) to authenticated;
grant EXECUTE on function public.course_name_canonical(text) to postgres;
grant EXECUTE on function public.course_name_canonical(text) to public;
grant EXECUTE on function public.course_name_canonical(text) to service_role;
grant EXECUTE on function public.course_name_tokens(text) to anon;
grant EXECUTE on function public.course_name_tokens(text) to authenticated;
grant EXECUTE on function public.course_name_tokens(text) to postgres;
grant EXECUTE on function public.course_name_tokens(text) to public;
grant EXECUTE on function public.course_name_tokens(text) to service_role;
grant EXECUTE on function public.crear_grupo_del_cruce(uuid,text,integer) to postgres;
grant EXECUTE on function public.crear_grupo_del_cruce(uuid,text,integer) to service_role;
grant EXECUTE on function public.crear_grupo_en_juego(uuid,uuid,text,jsonb) to postgres;
grant EXECUTE on function public.crear_grupo_en_juego(uuid,uuid,text,jsonb) to service_role;
grant EXECUTE on function public.cruce_siguiente_en_juego(uuid) to postgres;
grant EXECUTE on function public.cruce_siguiente_en_juego(uuid) to service_role;
grant EXECUTE on function public.cupo_del_torneo_excedido(uuid,integer) to postgres;
grant EXECUTE on function public.delete_tournament(uuid) to postgres;
grant EXECUTE on function public.delete_tournament(uuid) to service_role;
grant EXECUTE on function public.desarmar_llave(uuid) to postgres;
grant EXECUTE on function public.desarmar_llave(uuid) to service_role;
grant EXECUTE on function public.descartar_ronda_libre(text) to authenticated;
grant EXECUTE on function public.descartar_ronda_libre(text) to postgres;
grant EXECUTE on function public.descartar_ronda_libre(text) to service_role;
grant EXECUTE on function public.deshacer_adjudicacion_por_retiro(uuid,uuid) to postgres;
grant EXECUTE on function public.deshacer_adjudicacion_por_retiro(uuid,uuid) to service_role;
grant EXECUTE on function public.deshacer_avance_llave(uuid) to postgres;
grant EXECUTE on function public.deshacer_avance_llave(uuid) to service_role;
grant EXECUTE on function public.deshacer_decision_del_cruce(uuid) to postgres;
grant EXECUTE on function public.deshacer_decision_del_cruce(uuid) to service_role;
grant EXECUTE on function public.deshacer_retiro(uuid,uuid[],integer) to postgres;
grant EXECUTE on function public.deshacer_retiro(uuid,uuid[],integer) to service_role;
grant EXECUTE on function public.deshacer_tarjeta_del_cruce(uuid,uuid) to postgres;
grant EXECUTE on function public.deshacer_tarjeta_del_cruce(uuid,uuid) to service_role;
grant EXECUTE on function public.editar_handicap_inscrito(uuid,numeric,numeric,boolean,numeric,jsonb,jsonb) to postgres;
grant EXECUTE on function public.editar_handicap_inscrito(uuid,numeric,numeric,boolean,numeric,jsonb,jsonb) to service_role;
grant EXECUTE on function public.editar_jugadores_skins(uuid,jsonb,jsonb) to postgres;
grant EXECUTE on function public.editar_jugadores_skins(uuid,jsonb,jsonb) to service_role;
grant EXECUTE on function public.eliminar_cuenta(uuid) to postgres;
grant EXECUTE on function public.eliminar_cuenta(uuid) to service_role;
grant EXECUTE on function public.enroll_player(uuid,text,uuid,text,numeric,uuid,text) to postgres;
grant EXECUTE on function public.enroll_player(uuid,text,uuid,text,numeric,uuid,text) to service_role;
grant EXECUTE on function public.equipo_excede_su_tope(uuid,integer,integer) to postgres;
grant EXECUTE on function public.es_tabla_stableford_valida(jsonb) to anon;
grant EXECUTE on function public.es_tabla_stableford_valida(jsonb) to authenticated;
grant EXECUTE on function public.es_tabla_stableford_valida(jsonb) to postgres;
grant EXECUTE on function public.es_tabla_stableford_valida(jsonb) to service_role;
grant EXECUTE on function public.escribir_handicap_de_equipo_de_club(text,uuid,integer) to authenticated;
grant EXECUTE on function public.escribir_handicap_de_equipo_de_club(text,uuid,integer) to postgres;
grant EXECUTE on function public.escribir_handicap_de_equipo_de_club(text,uuid,integer) to service_role;
grant EXECUTE on function public.escritura_de_tarjeta_de_torneo(uuid,integer) to postgres;
grant EXECUTE on function public.exec_sql(text) to postgres;
grant EXECUTE on function public.exec_sql(text) to service_role;
grant EXECUTE on function public.finalizar_ronda_libre(text,timestamp with time zone) to anon;
grant EXECUTE on function public.finalizar_ronda_libre(text,timestamp with time zone) to authenticated;
grant EXECUTE on function public.finalizar_ronda_libre(text,timestamp with time zone) to postgres;
grant EXECUTE on function public.finalizar_ronda_libre(text,timestamp with time zone) to service_role;
grant EXECUTE on function public.golpes_tardios_del_torneo(uuid) to authenticated;
grant EXECUTE on function public.golpes_tardios_del_torneo(uuid) to postgres;
grant EXECUTE on function public.golpes_tardios_del_torneo(uuid) to service_role;
grant EXECUTE on function public.grupos_fijos_guard_grupo() to postgres;
grant EXECUTE on function public.grupos_fijos_guard_grupo() to service_role;
grant EXECUTE on function public.grupos_fijos_guard_inscrito() to postgres;
grant EXECUTE on function public.grupos_fijos_guard_inscrito() to service_role;
grant EXECUTE on function public.grupos_fijos_guard_jugadores_de_grupo() to postgres;
grant EXECUTE on function public.grupos_fijos_guard_jugadores_de_grupo() to service_role;
grant EXECUTE on function public.guard_tournament_drafts_owner_change() to postgres;
grant EXECUTE on function public.guard_tournament_drafts_owner_change() to service_role;
grant EXECUTE on function public.guardar_hole_score(jsonb,bigint,uuid) to postgres;
grant EXECUTE on function public.guardar_hole_score(jsonb,bigint,uuid) to service_role;
grant EXECUTE on function public.guardar_tarjeta_ronda_libre(jsonb) to authenticated;
grant EXECUTE on function public.guardar_tarjeta_ronda_libre(jsonb) to postgres;
grant EXECUTE on function public.guardar_tarjeta_ronda_libre(jsonb) to service_role;
grant EXECUTE on function public.handle_new_user() to postgres;
grant EXECUTE on function public.handle_new_user() to service_role;
grant EXECUTE on function public.has_tournament_permission(uuid,public.tournament_permission) to anon;
grant EXECUTE on function public.has_tournament_permission(uuid,public.tournament_permission) to authenticated;
grant EXECUTE on function public.has_tournament_permission(uuid,public.tournament_permission) to postgres;
grant EXECUTE on function public.has_tournament_permission(uuid,public.tournament_permission) to service_role;
grant EXECUTE on function public.huella_de_la_tarjeta(uuid) to postgres;
grant EXECUTE on function public.huella_de_la_tarjeta(uuid) to service_role;
grant EXECUTE on function public.indice_de_metadata(jsonb) to postgres;
grant EXECUTE on function public.indice_de_metadata(jsonb) to service_role;
grant EXECUTE on function public.is_draft_collaborator(uuid,uuid) to anon;
grant EXECUTE on function public.is_draft_collaborator(uuid,uuid) to authenticated;
grant EXECUTE on function public.is_draft_collaborator(uuid,uuid) to postgres;
grant EXECUTE on function public.is_draft_collaborator(uuid,uuid) to service_role;
grant EXECUTE on function public.is_ronda_manager(uuid) to anon;
grant EXECUTE on function public.is_ronda_manager(uuid) to authenticated;
grant EXECUTE on function public.is_ronda_manager(uuid) to postgres;
grant EXECUTE on function public.is_ronda_manager(uuid) to service_role;
grant EXECUTE on function public.liberar_equipo_de_ronda(text,uuid) to authenticated;
grant EXECUTE on function public.liberar_equipo_de_ronda(text,uuid) to postgres;
grant EXECUTE on function public.liberar_equipo_de_ronda(text,uuid) to service_role;
grant EXECUTE on function public.log_role_change() to postgres;
grant EXECUTE on function public.log_role_change() to service_role;
grant EXECUTE on function public.marcar_drive_equipo(uuid,text,integer,smallint,integer) to authenticated;
grant EXECUTE on function public.marcar_drive_equipo(uuid,text,integer,smallint,integer) to postgres;
grant EXECUTE on function public.marcar_drive_equipo(uuid,text,integer,smallint,integer) to service_role;
grant EXECUTE on function public.marcar_puntito_ronda_libre(text,uuid,integer,text,boolean,bigint,uuid) to authenticated;
grant EXECUTE on function public.marcar_puntito_ronda_libre(text,uuid,integer,text,boolean,bigint,uuid) to postgres;
grant EXECUTE on function public.marcar_puntito_ronda_libre(text,uuid,integer,text,boolean,bigint,uuid) to service_role;
grant EXECUTE on function public.marcar_retiro_ronda_libre(text,uuid,integer,bigint,uuid) to authenticated;
grant EXECUTE on function public.marcar_retiro_ronda_libre(text,uuid,integer,bigint,uuid) to postgres;
grant EXECUTE on function public.marcar_retiro_ronda_libre(text,uuid,integer,bigint,uuid) to service_role;
grant EXECUTE on function public.merge_ronda_player_scores(uuid,jsonb) to postgres;
grant EXECUTE on function public.merge_ronda_player_scores(uuid,jsonb) to service_role;
grant EXECUTE on function public.notify_cerebro_weights_change() to anon;
grant EXECUTE on function public.notify_cerebro_weights_change() to authenticated;
grant EXECUTE on function public.notify_cerebro_weights_change() to postgres;
grant EXECUTE on function public.notify_cerebro_weights_change() to public;
grant EXECUTE on function public.notify_cerebro_weights_change() to service_role;
grant EXECUTE on function public.protect_last_admin() to anon;
grant EXECUTE on function public.protect_last_admin() to authenticated;
grant EXECUTE on function public.protect_last_admin() to postgres;
grant EXECUTE on function public.protect_last_admin() to public;
grant EXECUTE on function public.protect_last_admin() to service_role;
grant EXECUTE on function public.puede_anotar_ronda(uuid) to authenticated;
grant EXECUTE on function public.puede_anotar_ronda(uuid) to postgres;
grant EXECUTE on function public.puede_anotar_ronda(uuid) to service_role;
grant EXECUTE on function public.rate_limit_hit(text,integer,integer) to postgres;
grant EXECUTE on function public.rate_limit_hit(text,integer,integer) to service_role;
grant EXECUTE on function public.reabrir_equipo_de_ronda(text,uuid) to authenticated;
grant EXECUTE on function public.reabrir_equipo_de_ronda(text,uuid) to postgres;
grant EXECUTE on function public.reabrir_equipo_de_ronda(text,uuid) to service_role;
grant EXECUTE on function public.reclamar_equipo_de_ronda(text,uuid) to authenticated;
grant EXECUTE on function public.reclamar_equipo_de_ronda(text,uuid) to postgres;
grant EXECUTE on function public.reclamar_equipo_de_ronda(text,uuid) to service_role;
grant EXECUTE on function public.remove_tournament_member(uuid,uuid) to authenticated;
grant EXECUTE on function public.remove_tournament_member(uuid,uuid) to postgres;
grant EXECUTE on function public.remove_tournament_member(uuid,uuid) to service_role;
grant EXECUTE on function public.resolve_and_link_course(text,jsonb,real,text) to authenticated;
grant EXECUTE on function public.resolve_and_link_course(text,jsonb,real,text) to postgres;
grant EXECUTE on function public.resolve_and_link_course(text,jsonb,real,text) to service_role;
grant EXECUTE on function public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean) to authenticated;
grant EXECUTE on function public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean) to postgres;
grant EXECUTE on function public.resolver_golpes_tardios(uuid,uuid,jsonb,boolean) to service_role;
grant EXECUTE on function public.restamp_round_metrics_target(uuid,numeric) to postgres;
grant EXECUTE on function public.restamp_round_metrics_target(uuid,numeric) to service_role;
grant EXECUTE on function public.rls_write_policies_audit() to postgres;
grant EXECUTE on function public.rls_write_policies_audit() to service_role;
grant EXECUTE on function public.ronda_equipos_anotador_guard() to postgres;
grant EXECUTE on function public.ronda_equipos_anotador_nombre() to postgres;
grant EXECUTE on function public.ronda_equipos_drives_solo_por_rpc() to postgres;
grant EXECUTE on function public.ronda_equipos_handicap_de_club_solo_por_rpc() to postgres;
grant EXECUTE on function public.ronda_equipos_scores_de_su_anotador() to postgres;
grant EXECUTE on function public.ronda_equipos_terminado_guard() to postgres;
grant EXECUTE on function public.ronda_libre_equipo_falta_handicap(text,text,numeric) to postgres;
grant EXECUTE on function public.ronda_libre_equipo_falta_handicap(text,text,numeric) to service_role;
grant EXECUTE on function public.ronda_libre_falta_handicap_de_club(uuid) to postgres;
grant EXECUTE on function public.ronda_libre_falta_handicap_de_club(uuid) to service_role;
grant EXECUTE on function public.ronda_libre_jugadores_hcp_a_mano_vigente() to postgres;
grant EXECUTE on function public.ronda_libre_jugadores_scores_por_la_tabla() to postgres;
grant EXECUTE on function public.ronda_libre_tarjeta_completa(jsonb,integer) to postgres;
grant EXECUTE on function public.ronda_libre_tarjeta_completa(jsonb,integer) to service_role;
grant EXECUTE on function public.ronda_libre_tarjeta_tiene_golpes(jsonb,jsonb) to postgres;
grant EXECUTE on function public.ronda_libre_tarjeta_tiene_golpes(jsonb,jsonb) to service_role;
grant EXECUTE on function public.ronda_libre_tiene_golpes(uuid) to postgres;
grant EXECUTE on function public.ronda_libre_tiene_golpes(uuid) to service_role;
grant EXECUTE on function public.ronda_libre_x_sin_golpes(jsonb,jsonb) to anon;
grant EXECUTE on function public.ronda_libre_x_sin_golpes(jsonb,jsonb) to authenticated;
grant EXECUTE on function public.ronda_libre_x_sin_golpes(jsonb,jsonb) to postgres;
grant EXECUTE on function public.ronda_libre_x_sin_golpes(jsonb,jsonb) to service_role;
grant EXECUTE on function public.rondas_libres_anotador_solo_por_rpc() to postgres;
grant EXECUTE on function public.rondas_libres_creador_solo_servidor() to postgres;
grant EXECUTE on function public.rondas_libres_si_solo_servidor() to postgres;
grant EXECUTE on function public.rondas_libres_stableford_solo_servidor() to postgres;
grant EXECUTE on function public.search_chunks_hybrid(public.vector,text,numeric,integer,text[],text) to postgres;
grant EXECUTE on function public.search_chunks_hybrid(public.vector,text,numeric,integer,text[],text) to service_role;
grant EXECUTE on function public.skins_congelado_jugador() to postgres;
grant EXECUTE on function public.skins_congelado_jugador() to service_role;
grant EXECUTE on function public.skins_congelado_ronda() to postgres;
grant EXECUTE on function public.skins_congelado_ronda() to service_role;
grant EXECUTE on function public.skins_ronda_empezada(uuid) to postgres;
grant EXECUTE on function public.skins_ronda_empezada(uuid) to service_role;
grant EXECUTE on function public.soltar_tarjeta_del_cruce(uuid,uuid,boolean) to postgres;
grant EXECUTE on function public.soltar_tarjeta_del_cruce(uuid,uuid,boolean) to service_role;
grant EXECUTE on function public.tarjeta_jugada(uuid) to postgres;
grant EXECUTE on function public.tarjeta_jugada(uuid) to service_role;
grant EXECUTE on function public.tarjeta_tiene_anotaciones(jsonb) to postgres;
grant EXECUTE on function public.tarjeta_tiene_anotaciones(jsonb) to service_role;
grant EXECUTE on function public.terminar_equipo_de_ronda(text,uuid) to authenticated;
grant EXECUTE on function public.terminar_equipo_de_ronda(text,uuid) to postgres;
grant EXECUTE on function public.terminar_equipo_de_ronda(text,uuid) to service_role;
grant EXECUTE on function public.timba_registrar_secuencia(uuid,text,bigint,uuid) to postgres;
grant EXECUTE on function public.timba_registrar_secuencia(uuid,text,bigint,uuid) to service_role;
grant EXECUTE on function public.timba_ronda_para_escribir(text,uuid) to postgres;
grant EXECUTE on function public.timba_ronda_para_escribir(text,uuid) to service_role;
grant EXECUTE on function public.torneo_con_grupos_fijos(uuid) to authenticated;
grant EXECUTE on function public.torneo_con_grupos_fijos(uuid) to postgres;
grant EXECUTE on function public.torneo_con_grupos_fijos(uuid) to service_role;
grant EXECUTE on function public.torneos_dos_formatos_coherencia() to postgres;
grant EXECUTE on function public.torneos_dos_formatos_unir_miembros() to postgres;
grant EXECUTE on function public.torneos_dos_formatos_unir_miembros() to service_role;
grant EXECUTE on function public.touch_tournament_drafts_updated_at() to anon;
grant EXECUTE on function public.touch_tournament_drafts_updated_at() to authenticated;
grant EXECUTE on function public.touch_tournament_drafts_updated_at() to postgres;
grant EXECUTE on function public.touch_tournament_drafts_updated_at() to public;
grant EXECUTE on function public.touch_tournament_drafts_updated_at() to service_role;
grant EXECUTE on function public.tournament_access_of(uuid,uuid) to postgres;
grant EXECUTE on function public.tournament_access_of(uuid,uuid) to service_role;
grant EXECUTE on function public.tournament_bracket_matches_guard() to postgres;
grant EXECUTE on function public.tournament_bracket_matches_guard() to service_role;
grant EXECUTE on function public.tournament_drafts_asegurar_dueno_colaborador() to postgres;
grant EXECUTE on function public.tournament_drafts_asegurar_dueno_colaborador() to service_role;
grant EXECUTE on function public.tournament_drafts_publicacion_solo_servidor() to postgres;
grant EXECUTE on function public.tournament_group_players_tarjeta_solo_servidor() to postgres;
grant EXECUTE on function public.tournament_groups_ronda_solo_por_servidor() to postgres;
grant EXECUTE on function public.tournament_ids_with_permission(public.tournament_permission) to anon;
grant EXECUTE on function public.tournament_ids_with_permission(public.tournament_permission) to authenticated;
grant EXECUTE on function public.tournament_ids_with_permission(public.tournament_permission) to postgres;
grant EXECUTE on function public.tournament_ids_with_permission(public.tournament_permission) to service_role;
grant EXECUTE on function public.tournament_member_cap() to postgres;
grant EXECUTE on function public.tournament_member_cap() to service_role;
grant EXECUTE on function public.tournament_member_scope(uuid) to postgres;
grant EXECUTE on function public.tournament_member_scope(uuid) to service_role;
grant EXECUTE on function public.tournaments_organizer_id_solo_privilegiado() to postgres;
grant EXECUTE on function public.tournaments_organizer_id_solo_privilegiado() to service_role;
grant EXECUTE on function public.tournaments_stableford_fijo_en_juego() to postgres;
grant EXECUTE on function public.unaccent_immutable(text) to anon;
grant EXECUTE on function public.unaccent_immutable(text) to authenticated;
grant EXECUTE on function public.unaccent_immutable(text) to postgres;
grant EXECUTE on function public.unaccent_immutable(text) to public;
grant EXECUTE on function public.unaccent_immutable(text) to service_role;
grant EXECUTE on function public.update_updated_at() to postgres;
grant EXECUTE on function public.update_updated_at() to service_role;
grant EXECUTE on function public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer) to authenticated;
grant EXECUTE on function public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer) to postgres;
grant EXECUTE on function public.upsert_ronda_equipos_scores(uuid,text,jsonb,bigint,uuid,integer) to service_role;
grant EXECUTE on function public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer) to anon;
grant EXECUTE on function public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer) to authenticated;
grant EXECUTE on function public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer) to postgres;
grant EXECUTE on function public.upsert_ronda_libre_scores(uuid,text,jsonb,bigint,uuid,integer) to service_role;
grant EXECUTE on function public.usuario_es_admin() to anon;
grant EXECUTE on function public.usuario_es_admin() to authenticated;
grant EXECUTE on function public.usuario_es_admin() to postgres;
grant EXECUTE on function public.usuario_es_admin() to service_role;
grant EXECUTE on function public.usuario_puede_crear_timba() to anon;
grant EXECUTE on function public.usuario_puede_crear_timba() to authenticated;
grant EXECUTE on function public.usuario_puede_crear_timba() to postgres;
grant EXECUTE on function public.usuario_puede_crear_timba() to service_role;
grant EXECUTE on function public.validate_score_delta(jsonb) to anon;
grant EXECUTE on function public.validate_score_delta(jsonb) to authenticated;
grant EXECUTE on function public.validate_score_delta(jsonb) to postgres;
grant EXECUTE on function public.validate_score_delta(jsonb) to public;
grant EXECUTE on function public.validate_score_delta(jsonb) to service_role;
-- ===== 11. default ACL =====
alter default privileges for role postgres in schema public revoke all on tables from public, anon, authenticated, service_role, postgres;
alter default privileges for role postgres in schema public revoke all on sequences from public, anon, authenticated, service_role, postgres;
alter default privileges for role postgres in schema public revoke all on functions from public, anon, authenticated, service_role, postgres;
alter default privileges for role postgres in schema public revoke all on types from public, anon, authenticated, service_role, postgres;
alter default privileges for role postgres in schema public grant SELECT, UPDATE, USAGE on sequences to postgres;
alter default privileges for role postgres in schema public grant SELECT, UPDATE, USAGE on sequences to service_role;
alter default privileges for role postgres in schema public grant EXECUTE on functions to postgres;
alter default privileges for role postgres in schema public grant EXECUTE on functions to service_role;
alter default privileges for role postgres in schema public grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on tables to postgres;
alter default privileges for role postgres in schema public grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on tables to service_role;
-- ===== 12. storage =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('inbox-photos', 'inbox-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'audio/ogg', 'audio/mpeg']::text[])
  on conflict (id) do update set name=excluded.name, public=excluded.public, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('tournament-covers', 'tournament-covers', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']::text[])
  on conflict (id) do update set name=excluded.name, public=excluded.public, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
-- ===== 13. esquema public =====
revoke all on schema public from public, anon, authenticated, service_role, postgres;
grant USAGE on schema public to anon;
grant USAGE on schema public to authenticated;
grant USAGE on schema public to postgres;
grant USAGE on schema public to public;
grant USAGE on schema public to service_role;
notify pgrst, 'reload schema';
