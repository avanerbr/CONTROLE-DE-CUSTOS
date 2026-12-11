"use client";

import { useMemo, useState } from "react";
import MonthPicker from "@/components/MonthPicker";
import BillCard, { AddBill } from "@/components/BillCard";
import { StepHeader } from "@/components/ui";
import { currentMonthRef, formatBRL } from "@/lib/utils";
import { useMonthData } from "@/lib/useFinanceData";
import { moveCategory } from "@/lib/actions";
import { OWNERS, computeMonth, ownerOf } from "@/lib/finance";
import type { ExpenseView, Owner, Person } from "@/types/database";

export default function ContasPage() {
  const [month, setMonth] = useState(currentMonthRef());
  const { expenses, incomes, retiradas, categories, settings, loading, error, reload } = useMonthData(month);
  const [dragOver, setDragOver] = useState<Owner | null>(null);

  const r = useMemo(() => computeMonth(expenses, incomes, retiradas, settings), [expenses, incomes, retiradas, settings]);

  const byOwner = (o: Owner) =>
    expenses
      .filter((e) => ownerOf(e.group_type) === o)
      .sort((a, b) => Number(a.paid) - Number(b.paid) || Number(b.amount) - Number(a.amount));

  async function onDrop(ev: React.DragEvent, to: Owner) {
    ev.preventDefault();
    setDragOver(null);
    const raw = ev.dataTransfer.getData("text/category");
    if (!raw) return;
    const cat = JSON.parse(raw);
    const current = categories.find((c) => c.id === cat.id);
    if (current && ownerOf(current.group_type) === to) return;
    await moveCategory(cat, to);
    reload();
  }

  const header = (o: Owner) => {
    if (o === "empresa") {
      return { entra: r.faturamento, sai: r.faturamento - r.ficaNaAvaner, sobra: r.ficaNaAvaner, entraLabel: "Faturamento" };
    }
    const p = r.pessoa[o as Person];
    return { entra: p.entra, sai: p.sai, sobra: p.sobra, entraLabel: "Recebe" };
  };

  return (
    <div className="space-y-6">
      <StepHeader
        step={3}
        title="Contas de cada um"
        subtitle="Cada conta mora na coluna de quem paga. Arraste um cartão para outra coluna para trocar o dono (vale para todos os meses daquela conta). Clique no valor para editar e no quadrado para marcar como pago."
        right={<MonthPicker value={month} onChange={setMonth} />}
        prev={{ href: "/empresa", label: "Passo 2: Avaner" }}
        next={{ href: "/dashboard", label: "Ver resumo" }}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid lg:grid-cols-3 gap-4 items-start">
        {OWNERS.map((o) => {
          const items = byOwner(o.key);
          const h = header(o.key);
          const pagas = items.filter((e) => e.paid).length;
          return (
            <div
              key={o.key}
              onDragOver={(ev) => {
                ev.preventDefault();
                setDragOver(o.key);
              }}
              onDragLeave={() => setDragOver((d) => (d === o.key ? null : d))}
              onDrop={(ev) => onDrop(ev, o.key)}
              className={`rounded-xl border bg-slate-50/70 p-3 space-y-3 transition-colors ${
                dragOver === o.key ? "border-slate-900 bg-slate-100" : "border-slate-200"
              }`}
            >
              <div className="rounded-lg bg-white border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: o.color }} />
                    {o.label}
                  </h2>
                  <span className="text-xs text-slate-400">
                    {pagas}/{items.length} pagas
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2 text-center">
                  <Stat label={h.entraLabel} v={h.entra} tone="text-green-700" />
                  <Stat label="Sai" v={h.sai} tone="text-slate-700" />
                  <Stat label="Sobra" v={h.sobra} tone={h.sobra < 0 ? "text-red-600" : "text-slate-900"} strong />
                </div>
              </div>

              <FlowNote owner={o.key} r={r} />

              <div className="space-y-1.5">
                {items.map((e: ExpenseView) => (
                  <BillCard key={e.id} e={e} onChanged={reload} draggable />
                ))}
                {items.length === 0 && !loading && (
                  <p className="text-sm text-slate-400 text-center py-4">Nenhuma conta neste mês.</p>
                )}
              </div>

              <AddBill
                owner={o.key}
                month={month}
                categories={categories}
                usedCategoryIds={new Set(items.map((e) => e.category_id))}
                onAdded={reload}
              />
            </div>
          );
        })}
      </div>
      {loading && <p className="text-xs text-slate-400">Atualizando...</p>}
    </div>
  );
}

function Stat({ label, v, tone, strong }: { label: string; v: number; tone: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className={`text-sm ${strong ? "font-semibold" : "font-medium"} ${tone} whitespace-nowrap`}>{formatBRL(v)}</p>
    </div>
  );
}

/** Mostra o dinheiro passando da Avaner para cada um. */
function FlowNote({ owner, r }: { owner: Owner; r: ReturnType<typeof computeMonth> }) {
  if (owner === "empresa") {
    const pl = r.proLabore.michael + r.proLabore.jamille;
    return (
      <div className="text-xs text-slate-500 px-1 space-y-0.5">
        <p>
          Impostos: {formatBRL(r.impostos)}
          {r.impostosLancados === 0 && r.impostos > 0 ? " (estimado)" : ""}
        </p>
        <p>
          Pró-labore pago a vocês: {formatBRL(pl)} → Michael {formatBRL(r.proLabore.michael)} · Jamille{" "}
          {formatBRL(r.proLabore.jamille)}
        </p>
      </div>
    );
  }
  const p = owner as Person;
  const extra = r.distribuicao[p] + r.reembolso[p] + r.pessoa[p].outrasRendas;
  return (
    <p className="text-xs text-slate-500 px-1">
      Pró-labore da Avaner: {formatBRL(r.proLabore[p])}
      {extra > 0 ? ` + outras entradas ${formatBRL(extra)}` : ""}
    </p>
  );
}
