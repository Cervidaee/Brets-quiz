-- Bret's Quiz : tables indépendantes du Grand Prix de Noël.
-- À exécuter dans le SQL Editor du même projet Supabase.
-- Les règles RLS et les politiques seront ajoutées avec les fonctions de jeu,
-- afin de ne pas ouvrir les tables prématurément.

create table if not exists public.brets_games (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_name text not null,
  status text not null default 'lobby'
    check (status in ('lobby','smell','smell_reveal','taste','taste_reveal','results','podium','finished')),
  current_round integer not null default 1 check (current_round between 1 and 6),
  current_stage text not null default 'lobby'
    check (current_stage in ('lobby','smell','smell_reveal','taste','taste_reveal','results','podium')),
  created_at timestamptz not null default now()
);

create table if not exists public.brets_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.brets_games(id) on delete cascade,
  display_name text not null,
  joined_at timestamptz not null default now(),
  unique (game_id, display_name)
);

create table if not exists public.brets_answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.brets_games(id) on delete cascade,
  player_id uuid not null references public.brets_players(id) on delete cascade,
  round_number integer not null check (round_number between 1 and 6),
  stage text not null check (stage in ('smell','taste')),
  answers jsonb not null default '[]'::jsonb,
  submitted_at timestamptz,
  points numeric(5,1) not null default 0,
  unique (player_id, round_number, stage)
);

create index if not exists brets_players_game_id_idx on public.brets_players(game_id);
create index if not exists brets_answers_game_round_idx on public.brets_answers(game_id, round_number, stage);

-- Les six recettes officielles du quiz seront stockées côté configuration maître,
-- jamais exposées aux joueurs avant la phase de révélation.
