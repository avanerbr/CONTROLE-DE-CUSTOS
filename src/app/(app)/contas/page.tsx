"use client";

import { useMemo, useState } from "react";
import MonthPicker from "@/components/MonthPicker";
import BillCard, { AddBill } from "@/components/BillCard";
import CommissionCard from "@/components/CommissionCard";
import { StepHeader } from "@/components/ui";
import { currentMonthRef, formatBRL } from "@/lib/utils";
import { useMonthData } from "@/lib/useFinanceData";
import { moveCategory } from "@/lib/actions";
import { DRE_LINES, KINDS, OWNERS, computeMonth, isCommission, ownerOf } from "@/lib/finance";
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
      const pl = r.proLabore.michael + r.proLabore.jamille;
      const saidas = r.impostos + r.custosAvaner + pl;
      return { a: ["Faturamento", r.faturamento], b: ["Saídas", saidas], c: ["Lucro", r.faturamento - saidas], limit: r.faturamento, used: saidas };
    }
    const p = r.pessoa[o as Person];
    // arredonda para centavos: evita "-R$ 0,00" por diferença de fração de centavo
    const livre = Math.round((p.entra - p.sai) * 100) / 100;
    return {
      a: ["Recebe", p.entra],
      b: ["Contas", p.sai],
      c: [livre === 0 ? "Fechou certinho ✓" : livre > 0 ? "Ainda pode gastar" : "Passou do limite", livre === 0 ? 0 : livre],
      limit: p.entra,
      used: p.sai,
    };
  };

  /** Agrupa os cartões: Avaner pelas linhas do DRE; pessoas por tipo (casa, cartão...). */
  const groupsOf = (o: Owner, items: ExpenseView[]) => {
    const defs =
      o === "empresa"
        ? DRE_LINES.map((l) => ({ key: l.key as string, label: l.key === "impostos" ? "Simples Nacional" : l.label }))
        : KINDS.filter((k) => k.key !== "empresa").map((k) => ({ key: k.key as string, label: k.label }));
    const keyOf = (e: ExpenseView) => (o === "empresa" ? e.dre_line ?? "outros" : e.kind && e.kind !== "empresa" ? e.kind : "pessoal");
    return defs
      .map((d) => ({ ...d, items: items.filter((e) => keyOf(e) === d.key) }))
      .filter((g) => g.items.length > 0);
  };

  return (
    <div className="space-y-6">
      <StepHeader
        step={3}
        title="Contas de cada um"
        subtitle="Cada um paga as suas contas com o pró-labore — a barra mostra quanto do limite já foi. Arraste um cartão para outra coluna para trocar quem paga. Clique no valor para editar e no quadrado para marcar como pago."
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
                  <Stat label={h.a[0] as string} v={h.a[1] as number} tone="text-green-700" />
                  <Stat label={h.b[0] as string} v={h.b[1] as number} tone="text-slate-700" />
                  <Stat
                    label={h.c[0] as string}
                    v={
                      o.key === "empresa"
                        ? Math.round((h.c[1] as number) * 100) / 100 || 0
                        : Math.abs(h.c[1] as number)
                    }
                    tone={
                      (h.c[1] as number) < 0
                        ? "text-red-600"
                        : (h.c[0] as string).startsWith("Fechou")
                        ? "text-green-700"
                        : "text-slate-900"
                    }
                    strong
                  />
                </div>
                <UsageBar used={h.used} limit={h.limit} />
              </div>

              <FlowNote owner={o.key} r={r} />

              <div className="space-y-3">
                {groupsOf(o.key, items).map((g) => (
                  <div key={g.key} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-wide text-slate-400">
                      <span>{g.label}</span>
                      <span>{formatBRL(g.items.reduce((s, e) => s + Number(e.amount), 0))}</span>
                    </div>
                    {g.items.some(isCommission) && (
                      <CommissionCard items={g.items.filter(isCommission)} month={month} categories={categories} onChanged={reload} />
                    )}
                    {g.items
                      .filter((e) => !isCommission(e))
                      .map((e: ExpenseView) => (
                        <BillCard key={e.id} e={e} onChanged={reload} draggable />
                      ))}
                  </div>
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

function UsageBar({ used, limit }: { used: number; limit: number }) {
  if (limit <= 0) return null;
  const sobra = Math.round((limit - used) * 100) / 100;
  const ratio = used / limit;
  // vermelho só se passou de verdade; laranja quando está perto do fim mas ainda sobra; verde no resto (inclui fechar exato)
  const color = sobra < 0 ? "bg-red-500" : sobra > 0 && ratio > 0.85 ? "bg-amber-500" : "bg-green-600";
  return (
    <div className="mt-3">
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
      <p className="text-[10px] text-slate-400 mt-1 text-right">
        {sobra === 0 ? "100% usado — fechou certinho" : `${Math.round(ratio * 100)}% usado`}
      </p>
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
