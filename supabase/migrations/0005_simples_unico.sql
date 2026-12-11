-- ============================================================
-- Migration 0005: imposto da Avaner é um só — o Simples Nacional (DAS)
-- Junta "Imposto de Renda Empresa" dentro de "Simples Nacional (DAS)".
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

-- Se ainda não existir a conta do DAS, renomeia a de Imposto de Renda.
update public.categories
  set name = 'Simples Nacional (DAS)', dre_line = 'impostos', recurring = true
  where group_type = 'empresa' and name = 'Imposto de Renda Empresa'
    and not exists (
      select 1 from public.categories c where c.group_type = 'empresa' and c.name = 'Simples Nacional (DAS)'
    );

-- Se as duas existem, move os lançamentos do Imposto de Renda para o DAS.
update public.expenses e
  set category_id = das.id
  from public.categories ir, public.categories das
  where e.category_id = ir.id
    and ir.group_type = 'empresa' and ir.name = 'Imposto de Renda Empresa'
    and das.group_type = 'empresa' and das.name = 'Simples Nacional (DAS)';

-- Remove a conta de Imposto de Renda (já sem lançamentos).
delete from public.categories c
  where c.group_type = 'empresa' and c.name = 'Imposto de Renda Empresa'
    and not exists (select 1 from public.expenses e where e.category_id = c.id);

-- DAS é conta fixa da Avaner, na linha de impostos.
update public.categories set recurring = true, dre_line = 'impostos', kind = 'empresa', archived = false
  where group_type = 'empresa' and name = 'Simples Nacional (DAS)';

-- Se no mesmo mês ficaram dois DAS (um zerado criado sozinho), apaga o zerado.
delete from public.expenses e
  using public.categories das
  where e.category_id = das.id
    and das.group_type = 'empresa' and das.name = 'Simples Nacional (DAS)'
    and e.amount = 0
    and exists (
      select 1 from public.expenses o
      where o.category_id = das.id and o.id <> e.id and o.amount > 0
        and date_trunc('month', o.expense_date) = date_trunc('month', e.expense_date)
    );
