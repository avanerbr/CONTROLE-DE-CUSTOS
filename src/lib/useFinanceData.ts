"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ExpenseView, FinanceSettings, IncomeView, RetiradaView } from "@/types/database";

export const DEFAULT_SETTINGS: FinanceSettings = {
  id: 1,
  pro_labore_michael: 0,
  pro_labore_jamille: 0,
  distribuicao_michael: 0,
  distribuicao_jamille: 0,
  faturamento_medio: null,
  aliquota_simples: 10,
  reserva_pct: 10,
  casa_split_michael_pct: 50,
};

/** Carrega despesas, entradas e retiradas entre dois meses (yyyy-mm-01, inclusive) + configurações. */
export function useFinanceData(fromMonth: string, toMonth: string) {
  const [expenses, setExpenses] = useState<ExpenseView[]>([]);
  const [incomes, setIncomes] = useState<IncomeView[]>([]);
  const [retiradas, setRetiradas] = useState<RetiradaView[]>([]);
  const [settings, setSettings] = useState<FinanceSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const supabase = createClient();
    setLoading(true);
    setError(null);
    const [exp, inc, ret, set] = await Promise.all([
      supabase.from("expenses_view").select("*").gte("month_ref", fromMonth).lte("month_ref", toMonth),
      supabase.from("incomes_view").select("*").gte("month_ref", fromMonth).lte("month_ref", toMonth),
      supabase
        .from("retiradas_view")
        .select("*")
        .gte("month_ref", fromMonth)
        .lte("month_ref", toMonth)
        .order("withdrawal_date", { ascending: false }),
      supabase.from("finance_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (exp.error || inc.error || ret.error || set.error) {
      setError(
        "Não foi possível carregar os dados. Se acabou de atualizar o sistema, confira se o arquivo 0003 foi rodado no Supabase."
      );
    }
    setExpenses((exp.data as ExpenseView[]) ?? []);
    setIncomes((inc.data as IncomeView[]) ?? []);
    setRetiradas((ret.data as RetiradaView[]) ?? []);
    if (set.data) setSettings(set.data as FinanceSettings);
    setLoading(false);
  }, [fromMonth, toMonth]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { expenses, incomes, retiradas, settings, setSettings, loading, error, reload };
}

/** Soma n meses a um yyyy-mm-01. */
export function addMonths(monthRef: string, delta: number): string {
  const [y, m] = monthRef.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
