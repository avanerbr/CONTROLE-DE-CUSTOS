-- ============================================================================
-- INTERRUPTOR DO AGENTE FINANCEIRO (27/12/2026)
-- Liga/desliga o bot do Telegram pelo CRM (tela de Agentes). Linha única.
-- Quando financeiro_ligado = false, o bot não registra nada e avisa que está parado.
-- ============================================================================
create table if not exists public.bot_config (
  id int primary key default 1,
  financeiro_ligado boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint bot_config_single check (id = 1)
);
insert into public.bot_config (id, financeiro_ligado) values (1, true) on conflict (id) do nothing;
alter table public.bot_config enable row level security;
