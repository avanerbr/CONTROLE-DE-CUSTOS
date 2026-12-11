-- ============================================================
-- Migration 0006: Comissões numa conta só, com "favorecido" em cada pagamento
--
-- Junta contas como "Comissão - Ítalo", "Comissão - Expertise" numa conta
-- "Comissões" (linha Equipe e comissões), guardando o nome em "favorecido".
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

alter table public.expenses add column if not exists payee text;

-- Conta única de comissões da Avaner
insert into public.categories (name, group_type, color, recurring, dre_line, kind)
select 'Comissões', 'empresa', '#0d9488', false, 'equipe', 'empresa'
where not exists (
  select 1 from public.categories where group_type = 'empresa' and name = 'Comissões'
);

update public.categories set dre_line = 'equipe', kind = 'empresa', archived = false, recurring = false
  where group_type = 'empresa' and name = 'Comissões';

-- Move os lançamentos das contas "Comissão - Fulano" para "Comissões", com o favorecido
update public.expenses e
  set category_id = com.id,
      payee = coalesce(
        e.payee,
        nullif(trim(regexp_replace(old.name, '^\s*comiss(ão|ao|oes|ões)\s*[-–:]?\s*', '', 'i')), '')
      )
  from public.categories old, public.categories com
  where e.category_id = old.id
    and old.group_type = 'empresa'
    and old.name ilike 'comiss%'
    and old.name <> 'Comissões'
    and com.group_type = 'empresa' and com.name = 'Comissões';

-- Apaga as contas antigas de comissão que ficaram vazias
delete from public.categories c
  where c.group_type = 'empresa'
    and c.name ilike 'comiss%'
    and c.name <> 'Comissões'
    and not exists (select 1 from public.expenses e where e.category_id = c.id);

-- View de despesas com o favorecido no final
create or replace view public.expenses_view as
select
  e.id,
  e.amount,
  e.expense_date,
  date_trunc('month', e.expense_date)::date as month_ref,
  e.paid,
  e.note,
  e.where_to_pay,
  e.created_by,
  e.created_at,
  c.id as category_id,
  c.name as category_name,
  c.group_type,
  c.color,
  c.recurring,
  e.paid_with,
  e.reimbursed,
  c.dre_line,
  c.budget,
  c.kind,
  c.archived,
  e.payee
from public.expenses e
join public.categories c on c.id = e.category_id;
