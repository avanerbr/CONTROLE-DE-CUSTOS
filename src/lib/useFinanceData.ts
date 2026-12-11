"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { currentMonthRef } from "@/lib/utils";
import type {
  Category,
  ExpenseView,
  FinanceSettings,
  IncomeView,
  PaidWith,
  RetiradaView,
} from "@/types/database";

export const DEFAULT_SETTINGS: FinanceSettings = {
  id: 1,
  pro_labore_michael: 0,
  pro_labore_jamille: 0,
  distribuicao_michael: 0,
  distribuicao_jamille: 0,
  faturamento_medio: null,
  aliquota_simples: 10,
  reserva_pct: 0,
  casa_split_michael_pct: 100,
};

/** Soma n meses a um yyyy-mm-01. */
export function addMonths(monthRef: string, delta: number): string {
  const [y, m] = monthRef.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

// Evita gerar duas vezes o mesmo mês se a tela carregar duas vezes seguidas.
const inFlight = new Map<string, Promise<void>>();

/** Contas fixas: cria o lançamento do mês copiando o valor do último mês. */
async function ensureRecurring(supabase: SupabaseClient, cats: Category[], monthRef: string) {
  const recurring = cats.filter((c) => c.recurring && !c.archived);
  if (recurring.length === 0) return;

  const { data: existing, error } = await supabase
    .from("expenses")
    .select("category_id")
    .gte("expense_date", monthRef)
    .lt("expense_date", addMonths(monthRef, 1));
  if (error || !existing) return; // falha de leitura nunca vira "mês vazio"

  const have = new Set(existing.map((e: { category_id: string }) => e.category_id));
  const missing = recurring.filter((c) => !have.has(c.id));
  if (missing.length === 0) return;

  const rows: { category_id: string; amount: number; expense_date: string; paid: boolean; paid_with: PaidWith | null }[] = [];
  for (const cat of missing) {
    const { data: prev, error: prevError } = await supabase
      .from("expenses")
      .select("amount, paid_with")
      .eq("category_id", cat.id)
      .lt("expense_date", monthRef)
      .order("expense_date", { ascending: false })
      .limit(1);
    if (prevError || !prev) return;
    const p = prev[0] as { amount: number; paid_with: PaidWith | null } | undefined;
    rows.push({
      category_id: cat.id,
      amount: p ? Number(p.amount) : 0,
      expense_date: monthRef,
      paid: false,
      paid_with: p?.paid_with ?? null,
    });
  }

  // Confere de novo logo antes de gravar.
  const { data: latest, error: latestError } = await supabase
    .from("expenses")
    .select("category_id")
    .gte("expense_date", monthRef)
    .lt("expense_date", addMonths(monthRef, 1));
  if (latestError || !latest) return;
  const latestIds = new Set(latest.map((e: { category_id: string }) => e.category_id));
  const toInsert = rows.filter((r) => !latestIds.has(r.category_id));
  if (toInsert.length > 0) await supabase.from("expenses").insert(toInsert);
}

/** Pró-labore do mês atual: cria sozinho com o valor padrão, se ainda não existir. */
async function ensureProLabore(supabase: SupabaseClient, settings: FinanceSettings, monthRef: string) {
  if (monthRef !== currentMonthRef()) return;
  const { data, error } = await supabase
    .from("retiradas")
    .select("person")
    .eq("kind", "pro_labore")
    .gte("withdrawal_date", monthRef)
    .lt("withdrawal_date", addMonths(monthRef, 1));
  if (error || !data) return;
  const have = new Set(data.map((r: { person: string }) => r.person));
  const rows = (
    [
      ["michael", Number(settings.pro_labore_michael)],
      ["jamille", Number(settings.pro_labore_jamille)],
    ] as const
  )
    .filter(([p, v]) => v > 0 && !have.has(p))
    .map(([person, amount]) => ({
      person,
      kind: "pro_labore",
      amount,
      withdrawal_date: monthRef,
      paid: false,
    }));
  if (rows.length > 0) await supabase.from("retiradas").insert(rows);
}

/** Tudo de um mês: contas, entradas, retiradas, categorias e configurações. */
export function useMonthData(month: string) {
  const [expenses, setExpenses] = useState<ExpenseView[]>([]);
  const [incomes, setIncomes] = useState<IncomeView[]>([]);
  const [retiradas, setRetiradas] = useState<RetiradaView[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<FinanceSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [exp, inc, ret, cat, set] = await Promise.all([
      supabase.from("expenses_view").select("*").eq("month_ref", month).order("amount", { ascending: false }),
      supabase.from("incomes_view").select("*").eq("month_ref", month).order("income_date", { ascending: true }),
      supabase.from("retiradas_view").select("*").eq("month_ref", month).order("withdrawal_date"),
      supabase.from("categories").select("*").eq("archived", false).order("name"),
      supabase.from("finance_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (exp.error || inc.error || ret.error || cat.error || set.error) {
      setError(
        "Não foi possível carregar os dados. Se acabou de atualizar o sistema, confira se o SQL 0004 foi rodado no Supabase."
      );
    } else {
      setError(null);
    }
    setExpenses((exp.data as ExpenseView[]) ?? []);
    setIncomes((inc.data as IncomeView[]) ?? []);
    setRetiradas((ret.data as RetiradaView[]) ?? []);
    setCategories((cat.data as Category[]) ?? []);
    if (set.data) setSettings(set.data as FinanceSettings);
    return { cats: (cat.data as Category[]) ?? [], settings: (set.data as FinanceSettings) ?? DEFAULT_SETTINGS, ok: !cat.error && !set.error };
  }, [month]);

  const reload = useCallback(async () => {
    await load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const first = await load();
      if (first.ok && !cancelled) {
        const key = month;
        if (!inFlight.has(key)) {
          const supabase = createClient();
          const job = (async () => {
            await ensureRecurring(supabase, first.cats, month);
            await ensureProLabore(supabase, first.settings, month);
          })().finally(() => inFlight.delete(key));
          inFlight.set(key, job);
        }
        await inFlight.get(key);
        if (!cancelled) await load();
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [month, load]);

  return { expenses, incomes, retiradas, categories, settings, loading, error, reload, setExpenses, setRetiradas };
}

/** Só leitura de um período (para o gráfico do Resumo). */
export function useRangeData(fromMonth: string, toMonth: string) {
  const [expenses, setExpenses] = useState<ExpenseView[]>([]);
  const [incomes, setIncomes] = useState<IncomeView[]>([]);
  const [retiradas, setRetiradas] = useState<RetiradaView[]>([]);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from("expenses_view").select("*").gte("month_ref", fromMonth).lte("month_ref", toMonth),
      supabase.from("incomes_view").select("*").gte("month_ref", fromMonth).lte("month_ref", toMonth),
      supabase.from("retiradas_view").select("*").gte("month_ref", fromMonth).lte("month_ref", toMonth),
    ]).then(([e, i, r]) => {
      setExpenses((e.data as ExpenseView[]) ?? []);
      setIncomes((i.data as IncomeView[]) ?? []);
      setRetiradas((r.data as RetiradaView[]) ?? []);
    });
  }, [fromMonth, toMonth]);

  return { expenses, incomes, retiradas };
}

/** Média do faturamento da Avaner nos 12 meses antes do mês atual (só meses com faturamento lançado). */
export function useFaturamentoMedio() {
  const [media, setMedia] = useState<{ valor: number; meses: number }>({ valor: 0, meses: 0 });
  useEffect(() => {
    const cur = currentMonthRef();
    createClient()
      .from("incomes_view")
      .select("amount, month_ref")
      .eq("group_type", "empresa")
      .gte("month_ref", addMonths(cur, -12))
      .lt("month_ref", cur)
      .then(({ data }) => {
        const byMonth = new Map<string, number>();
        for (const i of (data as { amount: number; month_ref: string }[]) ?? []) {
          byMonth.set(i.month_ref, (byMonth.get(i.month_ref) ?? 0) + Number(i.amount));
        }
        const vals = Array.from(byMonth.values()).filter((v) => v > 0);
        setMedia({ valor: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0, meses: vals.length });
      });
  }, []);
  return media;
}
