"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import MonthPicker from "@/components/MonthPicker";
import EvolutionChart from "@/components/EvolutionChart";
import { currentMonthRef, formatBRL, formatMonthLabel, lastNMonths } from "@/lib/utils";
import { useMonthData, useRangeData } from "@/lib/useFinanceData";
import { computeMonth, mixLabel, ownerLabel, ownerOf, pct } from "@/lib/finance";

export default function ResumoPage() {
  const [month, setMonth] = useState(currentMonthRef());
  const { expenses, incomes, retiradas, settings, loading, error } = useMonthData(month);
  const months = useMemo(() => lastNMonths(12), []);
  const hist = useRangeData(months[0], months[months.length - 1]);

  const r = useMemo(() => computeMonth(expenses, incomes, retiradas, settings), [expenses, incomes, retiradas, settings]);

  const chart = useMemo(
    () =>
      months.map((m) => {
        const x = computeMonth(
          hist.expenses.filter((e) => e.month_ref === m),
          hist.incomes.filter((i) => i.month_ref === m),
          hist.retiradas.filter((t) => t.month_ref === m),
          settings
        );
        const pl = x.proLabore.michael + x.proLabore.jamille;
        const despesas = x.impostos + x.custosAvaner + pl;
        return {
          label: formatMonthLabel(m),
          faturamento: x.faturamento,
          despesas,
          lucro: x.faturamento - despesas,
        };
      }),
    [months, hist, settings]
  );

  const proLabores = r.proLabore.michael + r.proLabore.jamille;
  const lucro = r.resultadoOperacao - proLabores;
  const pagas = expenses.filter((e) => e.paid).length;
  const proLancado = retiradas.some((x) => x.kind === "pro_labore");
  const proPago = retiradas.filter((x) => x.kind === "pro_labore").every((x) => x.paid) && proLancado;
  const overBudget = expenses.filter((e) => e.budget && Number(e.budget) > 0 && Number(e.amount) > Number(e.budget));
  const mixed = expenses.filter((e) => mixLabel(e) && mixLabel(e) !== "Reembolsado");

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Resumo</h1>
          <p className="text-sm text-slate-500">Quanto a Avaner faturou, gastou e lucrou no mês.</p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid sm:grid-cols-3 gap-3">
        <StepLink
          n={1}
          href="/faturamento"
          title="Faturamento"
          done={r.faturamento > 0}
          text={r.faturamento > 0 ? formatBRL(r.faturamento) : "Falta lançar"}
        />
        <StepLink
          n={2}
          href="/empresa"
          title="Avaner e pró-labore"
          done={proPago}
          text={!proLancado ? "Pró-labore não lançado" : proPago ? "Pró-labore pago" : "Pró-labore a pagar"}
        />
        <StepLink
          n={3}
          href="/contas"
          title="Contas de cada um"
          done={expenses.length > 0 && pagas === expenses.length}
          text={`${pagas} de ${expenses.length} contas pagas`}
        />
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <NumberCard title="Faturamento" v={r.faturamento} tone="text-green-700" hint="O que caiu na conta" />
          <NumberCard
            title="Despesas da Avaner"
            v={r.impostos + r.custosAvaner}
            tone="text-red-600"
            hint={`Simples ${formatBRL(r.impostos)} + operação ${formatBRL(r.custosAvaner)}`}
          />
          <NumberCard
            title="Pró-labores"
            v={proLabores}
            tone="text-slate-800"
            hint={`Michael ${formatBRL(r.proLabore.michael)} · Jamille ${formatBRL(r.proLabore.jamille)}`}
          />
          <NumberCard
            title="Lucro do mês"
            v={lucro}
            tone={lucro < 0 ? "text-red-600" : "text-slate-900"}
            hint={r.faturamento > 0 ? `Margem de ${pct(lucro / r.faturamento)}` : "Lance o faturamento"}
            strong
          />
        </div>
      )}

      {(overBudget.length > 0 || mixed.length > 0) && (
        <div className="grid md:grid-cols-2 gap-4">
          {overBudget.length > 0 && (
            <div className="card border-amber-200 bg-amber-50/40">
              <p className="text-sm font-medium text-amber-800 mb-2">Passou do teto</p>
              <ul className="space-y-1 text-sm">
                {overBudget.map((e) => (
                  <li key={e.id} className="flex justify-between">
                    <span>
                      {e.category_name} <span className="text-xs text-slate-400">({ownerLabel(ownerOf(e.group_type))})</span>
                    </span>
                    <span className="text-amber-700">
                      {formatBRL(Number(e.amount))} <span className="text-slate-400">/ {formatBRL(Number(e.budget))}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {mixed.length > 0 && (
            <div className="card border-red-200 bg-red-50/40">
              <p className="text-sm font-medium text-red-700 mb-2">Mistura PF / PJ</p>
              <ul className="space-y-1 text-sm">
                {mixed.map((e) => (
                  <li key={e.id} className="flex justify-between gap-2">
                    <span>
                      {e.category_name} <span className="text-xs text-red-600">· {mixLabel(e)}</span>
                    </span>
                    <span>{formatBRL(Number(e.amount))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <p className="text-sm font-medium text-slate-900">Últimos 12 meses</p>
        <p className="text-xs text-slate-500 mb-2">Faturamento, despesas da Avaner (já com os pró-labores) e o lucro que sobra.</p>
        <EvolutionChart data={chart} />
      </div>
    </div>
  );
}

function StepLink({ n, href, title, text, done }: { n: number; href: string; title: string; text: string; done: boolean }) {
  return (
    <Link href={href} className="card flex items-center gap-3 hover:border-slate-400 transition-colors py-3">
      <span
        className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${
          done ? "bg-green-600 text-white" : "bg-slate-100 text-slate-500"
        }`}
      >
        {done ? "✓" : n}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500 truncate">{text}</span>
      </span>
    </Link>
  );
}

function NumberCard({
  title,
  v,
  tone,
  hint,
  strong,
}: {
  title: string;
  v: number;
  tone: string;
  hint: string;
  strong?: boolean;
}) {
  return (
    <div className={`card ${strong ? "ring-1 ring-slate-900/10" : ""}`}>
      <p className="text-xs font-medium text-slate-500">{title}</p>
      <p className={`text-2xl font-semibold mt-1 ${tone}`}>{formatBRL(v)}</p>
      <p className="text-[11px] text-slate-400 mt-1 truncate">{hint}</p>
    </div>
  );
}
