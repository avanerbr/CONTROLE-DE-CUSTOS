"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import type { Category, ExpenseView, GroupType, IncomeView, PaidWith, RetiradaView } from "@/types/database";
import { currentMonthRef, formatBRL, formatMonthLabel, lastNMonths } from "@/lib/utils";
import MonthPicker from "@/components/MonthPicker";
import EvolutionChart, { EvolutionPoint } from "@/components/EvolutionChart";
import CategoryBreakdownChart, { BreakdownItem } from "@/components/CategoryBreakdownChart";
import { GROUPS, PAID_WITH, isCompanyPaidByPerson, isPersonalPaidByCompany } from "@/lib/finance";

const HISTORY_MONTHS = 12;
const ALERT_THRESHOLD = 1.2; // 20% acima da média histórica

const zeroTotals = (): Record<GroupType, number> => ({
  empresa: 0,
  casa: 0,
  michael: 0,
  jamille: 0,
  investimento: 0,
});

function defaultPaidWith(group: GroupType): PaidWith | "" {
  if (group === "empresa") return "conta_pj";
  if (group === "michael") return "cartao_michael";
  if (group === "jamille") return "cartao_jamille";
  return "";
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const supabase = createClient();
  const [month, setMonth] = useState(currentMonthRef());
  const [allExpenses, setAllExpenses] = useState<ExpenseView[]>([]);
  const [incomes, setIncomes] = useState<IncomeView[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [retiradas, setRetiradas] = useState<RetiradaView[]>([]);
  const [loading, setLoading] = useState(true);

  // lançamento rápido
  const [quickGroup, setQuickGroup] = useState<GroupType>("casa");
  const [quickPaidWith, setQuickPaidWith] = useState<PaidWith | "">("");
  const [quickAmount, setQuickAmount] = useState("");
  const [quickNote, setQuickNote] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  const months = useMemo(() => lastNMonths(HISTORY_MONTHS), []);

  async function loadAll() {
    setLoading(true);
    const [{ data: expensesData }, { data: incomesData }, { data: categoriesData }, { data: retiradasData }] =
      await Promise.all([
        supabase.from("expenses_view").select("*").gte("month_ref", months[0]).order("expense_date", { ascending: true }),
        supabase.from("incomes_view").select("*").eq("month_ref", month),
        supabase.from("categories").select("*").eq("archived", false),
        supabase.from("retiradas_view").select("*").eq("month_ref", month),
      ]);
    setRetiradas((retiradasData as RetiradaView[]) ?? []);
    if (expensesData) setAllExpenses(expensesData as ExpenseView[]);
    if (incomesData) setIncomes(incomesData as IncomeView[]);
    if (categoriesData) setCategories(categoriesData as Category[]);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const evolutionData: EvolutionPoint[] = useMemo(() => {
    return months.map((m) => {
      const inMonth = allExpenses.filter((e) => e.month_ref === m);
      const totals = zeroTotals();
      for (const e of inMonth) if (e.group_type in totals) totals[e.group_type] += Number(e.amount);
      return {
        label: formatMonthLabel(m),
        ...totals,
        total: Object.values(totals).reduce((a, b) => a + b, 0),
      };
    });
  }, [allExpenses, months]);

  const selectedMonthExpenses = useMemo(
    () => allExpenses.filter((e) => e.month_ref === month),
    [allExpenses, month]
  );

  const totalsByGroup = useMemo(() => {
    const totals = zeroTotals();
    for (const e of selectedMonthExpenses) if (e.group_type in totals) totals[e.group_type] += Number(e.amount);
    return totals;
  }, [selectedMonthExpenses]);

  const avaner = useMemo(() => {
    const faturamento = incomes.filter((i) => i.group_type === "empresa").reduce((s, i) => s + Number(i.amount), 0);
    const retirado = retiradas
      .filter((r) => r.kind !== "reembolso")
      .reduce((s, r) => s + Number(r.amount), 0);
    const mistura = selectedMonthExpenses.filter(isPersonalPaidByCompany).reduce((s, e) => s + Number(e.amount), 0);
    const devendo = selectedMonthExpenses
      .filter((e) => isCompanyPaidByPerson(e) && !e.reimbursed)
      .reduce((s, e) => s + Number(e.amount), 0);
    return { faturamento, custos: totalsByGroup.empresa, retirado, mistura, devendo };
  }, [incomes, retiradas, selectedMonthExpenses, totalsByGroup]);

  const budgetAlerts = useMemo(() => {
    const byCat = new Map<string, { name: string; group: GroupType; color: string; budget: number; current: number }>();
    for (const e of selectedMonthExpenses) {
      if (!e.budget || Number(e.budget) <= 0) continue;
      const cur = byCat.get(e.category_id) ?? {
        name: e.category_name,
        group: e.group_type,
        color: e.color,
        budget: Number(e.budget),
        current: 0,
      };
      cur.current += Number(e.amount);
      byCat.set(e.category_id, cur);
    }
    return Array.from(byCat.values())
      .filter((x) => x.current > x.budget)
      .sort((a, b) => b.current - b.budget - (a.current - a.budget));
  }, [selectedMonthExpenses]);

  function breakdownFor(group: GroupType): BreakdownItem[] {
    const map = new Map<string, BreakdownItem>();
    for (const e of selectedMonthExpenses.filter((x) => x.group_type === group)) {
      const existing = map.get(e.category_name);
      if (existing) {
        existing.value += Number(e.amount);
      } else {
        map.set(e.category_name, { name: e.category_name, value: Number(e.amount), color: e.color });
      }
    }
    return Array.from(map.values());
  }

  const alerts = useMemo(() => {
    const priorMonths = months.filter((m) => m < month).slice(-6);
    if (priorMonths.length === 0) return [];

    const byCategory = new Map<
      string,
      { name: string; group: GroupType; color: string; history: number[]; current: number }
    >();

    for (const e of allExpenses) {
      if (!priorMonths.includes(e.month_ref) && e.month_ref !== month) continue;
      const key = e.category_id;
      if (!byCategory.has(key)) {
        byCategory.set(key, {
          name: e.category_name,
          group: e.group_type,
          color: e.color,
          history: [],
          current: 0,
        });
      }
      const entry = byCategory.get(key)!;
      if (e.month_ref === month) {
        entry.current += Number(e.amount);
      }
    }

    for (const [key, entry] of byCategory) {
      const monthTotals = priorMonths.map((m) =>
        allExpenses
          .filter((e) => e.category_id === key && e.month_ref === m)
          .reduce((s, e) => s + Number(e.amount), 0)
      );
      entry.history = monthTotals;
    }

    const results: { name: string; group: GroupType; color: string; avg: number; current: number }[] = [];
    for (const entry of byCategory.values()) {
      const avg = entry.history.reduce((a, b) => a + b, 0) / entry.history.length;
      if (avg > 0 && entry.current > avg * ALERT_THRESHOLD) {
        results.push({ name: entry.name, group: entry.group, color: entry.color, avg, current: entry.current });
      }
    }

    return results.sort((a, b) => b.current - b.avg - (a.current - a.avg));
  }, [allExpenses, months, month]);

  async function handleQuickAdd(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(quickAmount.replace(",", "."));
    if (!value || value <= 0) {
      setQuickError("Informe um valor válido.");
      return;
    }

    // usa a primeira categoria "avulsa" do grupo escolhido; se não achar, usa a primeira categoria do grupo
    const groupCategories = categories.filter((c) => c.group_type === quickGroup);
    const targetCategory =
      groupCategories.find((c) => !c.recurring) ?? groupCategories[0];

    if (!targetCategory) {
      setQuickError("Crie uma categoria nesse grupo primeiro (em Categorias).");
      return;
    }

    setQuickSaving(true);
    setQuickError(null);

    const { error } = await supabase.from("expenses").insert({
      category_id: targetCategory.id,
      amount: value,
      expense_date: todayStr(),
      paid: true,
      note: quickNote || null,
      paid_with: quickPaidWith || null,
    });

    setQuickSaving(false);

    if (error) {
      setQuickError("Não foi possível salvar.");
      return;
    }

    setQuickAmount("");
    setQuickNote("");
    loadAll();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">Evolução dos gastos de Casa, Empresa e Investimento</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <form onSubmit={handleQuickAdd} className="card">
        <h2 className="font-medium text-slate-900 mb-3">Lançamento rápido de hoje</h2>
        <div className="grid sm:grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="label">Grupo</label>
            <select
              className="input"
              value={quickGroup}
              onChange={(e) => {
                setQuickGroup(e.target.value as GroupType);
                setQuickPaidWith(defaultPaidWith(e.target.value as GroupType));
              }}
            >
              {GROUPS.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Valor (R$)</label>
            <input
              className="input"
              inputMode="decimal"
              placeholder="0,00"
              value={quickAmount}
              onChange={(e) => setQuickAmount(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Pago com</label>
            <select
              className="input"
              value={quickPaidWith}
              onChange={(e) => setQuickPaidWith(e.target.value as PaidWith | "")}
            >
              <option value="">Não informado</option>
              {PAID_WITH.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2 md:col-span-1">
            <label className="label">O que é?</label>
            <input
              className="input"
              value={quickNote}
              onChange={(e) => setQuickNote(e.target.value)}
              placeholder="Ex.: almoço, uber..."
            />
          </div>
          <button type="submit" className="btn-primary" disabled={quickSaving}>
            {quickSaving ? "Salvando..." : "Adicionar"}
          </button>
        </div>
        {quickError && <p className="text-sm text-red-600 mt-2">{quickError}</p>}
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {GROUPS.map((g) => (
              <SummaryCard key={g.key} label={g.label} value={totalsByGroup[g.key]} color={g.color} />
            ))}
            <SummaryCard
              label="Total do mês"
              value={Object.values(totalsByGroup).reduce((a, b) => a + b, 0)}
              color="#0f172a"
            />
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="card">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-medium text-slate-500">Avaner no mês</p>
                <Link href="/dre" className="text-xs text-slate-500 underline">
                  Ver DRE completo
                </Link>
              </div>
              <Line label="Faturamento" value={avaner.faturamento} className="text-green-700" />
              <Line label="Custos da Avaner" value={-avaner.custos} className="text-red-600" />
              <Line
                label="Resultado da operação"
                value={avaner.faturamento - avaner.custos}
                strong
              />
              <Line label="Retirado por vocês (pró-labore + lucro)" value={-avaner.retirado} />
              <Line label="Fica na Avaner" value={avaner.faturamento - avaner.custos - avaner.retirado} strong />
            </div>
            <div className={`card ${avaner.mistura > 0 ? "border-red-200 bg-red-50/40" : ""}`}>
              <p className="text-xs font-medium text-slate-500 mb-2">Separação PF / PJ</p>
              {avaner.mistura === 0 && avaner.devendo === 0 ? (
                <p className="text-sm text-green-700">
                  ✓ Nenhuma mistura lançada neste mês. Tudo no lugar certo.
                </p>
              ) : (
                <>
                  {avaner.mistura > 0 && (
                    <Line
                      label="⚠ Contas pessoais pagas pela Avaner"
                      value={avaner.mistura}
                      className="text-red-600"
                    />
                  )}
                  {avaner.devendo > 0 && (
                    <Line
                      label="Gastos da Avaner pagos com dinheiro pessoal"
                      value={avaner.devendo}
                      className="text-amber-700"
                    />
                  )}
                  <p className="text-xs text-slate-500 mt-2">
                    O ideal é zerar os dois: a Avaner paga só o que é dela, e vocês pagam o pessoal
                    com o pró-labore.
                  </p>
                </>
              )}
            </div>
          </div>

          {budgetAlerts.length > 0 && (
            <div className="card border-amber-200 bg-amber-50/40">
              <h2 className="font-medium text-amber-800 mb-3">
                Passou do teto em {formatMonthLabel(month)}
              </h2>
              <ul className="space-y-2">
                {budgetAlerts.map((a) => (
                  <li
                    key={a.group + a.name}
                    className="flex items-center justify-between text-sm bg-white rounded-lg px-3 py-2 border border-amber-100"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: a.color }} />
                      {a.name}
                    </span>
                    <span className="text-amber-700 font-medium">
                      {formatBRL(a.current)}{" "}
                      <span className="text-slate-400 font-normal">(teto {formatBRL(a.budget)})</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <h2 className="font-medium text-slate-900 mb-4">
              Evolução dos últimos {HISTORY_MONTHS} meses
            </h2>
            <EvolutionChart data={evolutionData} />
          </div>

          {alerts.length > 0 && (
            <div className="card border-red-200 bg-red-50/40">
              <h2 className="font-medium text-red-700 mb-3">
                ⚠ Categorias acima da média histórica em {formatMonthLabel(month)}
              </h2>
              <ul className="space-y-2">
                {alerts.map((a) => (
                  <li
                    key={a.group + a.name}
                    className="flex items-center justify-between text-sm bg-white rounded-lg px-3 py-2 border border-red-100"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: a.color }} />
                      <span className="text-slate-800">{a.name}</span>
                      <span className="text-[10px] uppercase text-slate-400 border border-slate-200 rounded px-1.5 py-0.5">
                        {GROUPS.find((g) => g.key === a.group)?.short ?? a.group}
                      </span>
                    </div>
                    <span className="text-red-600 font-medium">
                      {formatBRL(a.current)}{" "}
                      <span className="text-slate-400 font-normal">
                        (média {formatBRL(a.avg)})
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {GROUPS.map((g) => (
              <div key={g.key} className="card">
                <h2 className="font-medium text-slate-900 mb-3">
                  {g.label} por categoria — {formatMonthLabel(month)}
                </h2>
                {breakdownFor(g.key).length > 0 ? (
                  <CategoryBreakdownChart data={breakdownFor(g.key)} />
                ) : (
                  <p className="text-sm text-slate-400">Sem lançamentos neste mês.</p>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="card">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-semibold mt-1" style={{ color }}>
        {formatBRL(value)}
      </p>
    </div>
  );
}

function Line({
  label,
  value,
  strong,
  className,
}: {
  label: string;
  value: number;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between text-sm ${
        strong ? "mt-1 pt-1 border-t border-slate-100 font-semibold" : "mt-1"
      }`}
    >
      <span className={strong ? "text-slate-800" : "text-slate-500"}>{label}</span>
      <span className={className ?? (value >= 0 ? "text-slate-900" : "text-red-600")}>{formatBRL(value)}</span>
    </div>
  );
}
