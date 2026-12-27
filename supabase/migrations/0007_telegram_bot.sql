-- ============================================================
-- Migration 0007: Bot financeiro do Telegram
-- Tabelas de apoio: chats liberados + confirmações pendentes.
-- Só o bot (service role) usa estas tabelas; RLS ligado e sem policy
-- (usuários do app não precisam enxergar).
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

create table if not exists public.telegram_chats (
  chat_id bigint primary key,
  person text,
  allowed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.telegram_pending (
  id uuid primary key default gen_random_uuid(),
  chat_id bigint not null,
  payload jsonb not null,
  resumo text not null,
  created_at timestamptz not null default now()
);
create index if not exists telegram_pending_chat_idx on public.telegram_pending (chat_id);

alter table public.telegram_chats enable row level security;
alter table public.telegram_pending enable row level security;
