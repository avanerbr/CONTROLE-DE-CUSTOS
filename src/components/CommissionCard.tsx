"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Category, ExpenseView } from "@/types/database";
import { addCommission, deleteExpense, updateExpense } from "@/lib/actions";
import { currentMonthRef, formatBRL } from "@/lib/utils";
import { addMonths } from "@/lib/useFinanceData";
import { parseMoney } from "@/lib/finance";
import { EditableMoney, EditableText, MoneyInput, PaidCheck } from "@/components/ui";

interface PayeeTotal {
  payee: string;
  total: number;
  count: number;
}

/** Totais por favorecido nos últimos 12 meses (inclui o mês atual). */
function usePayeeTotals(refreshKey: number) {
  const [totals, setTotals] = useState<PayeeTotal[]>([]);
  useEffect(() => {
    createClient()
      .from("expenses_view")
      .select("payee, amount")
      .eq("group_type", "empresa")
      .eq("category_name", "Comissões")
      .gte("month_ref", addMonths(currentMonthRef(), -11))
      .then(({ data }) => {
        const map = new Map<string, PayeeTotal>();
        for (const r of (data as { payee: string | null; amount: number }[]) ?? []) {
          const name = (r.payee ?? "Sem nome").trim();
          const key = name.toLowerCase();
          const cur = map.get(key) ?? { payee: name, total: 0, count: 0 };
          cur.total += Number(r.amount);
          cur.count += 1;
          map.set(key, cur);
        }
        setTotals(Array.from(map.values()).sort((a, b) => b.total - a.total));
      });
  }, [refreshKey]);
  return totals;
}

/** Conta única de comissões: cada linha é um pagamento com favorecido. */
export default function CommissionCard({
  items,
  month,
  categories,
  onChanged,
}: {
  items: ExpenseView[];
  month: string;
  categories: Category[];
  onChanged: () => void;
}) {
  const [refresh, setRefresh] = useState(0);
  const totals = usePayeeTotals(refresh);
  const [adding, setAdding] = useState(false);
  const [showTotals, setShowTotals] = useState(false);
  const [payee, setPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [paid, setPaid] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const total = items.reduce((s, e) => s + Number(e.amount), 0);

  async function run(p: Promise<unknown>) {
    await p;
    setRefresh((x) => x + 1);
    onChanged();
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    const error = await addCommission({ payee, amount: parseMoney(amount), month, paid, categories });
    if (error) return setErr(error);
    setPayee("");
    setAmount("");
    setErr(null);
    setAdding(false);
    run(Promise.resolve());
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-800">
          Comissões <span className="text-xs font-normal text-slate-400">· {items.length} pagamento(s)</span>
        </span>
        <span className="text-sm font-semibold text-slate-800">{formatBRL(total)}</span>
      </div>

      <div className="space-y-1">
        {items.map((e) => (
          <div key={e.id} className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1">
            <PaidCheck paid={e.paid} onToggle={() => run(updateExpense(e.id, { paid: !e.paid }))} />
            <div className="flex-1 min-w-0">
              <EditableText
                value={e.payee ?? "Sem nome"}
                onSave={(v) => run(updateExpense(e.id, { payee: v }))}
                className="text-slate-700 max-w-full"
              />
            </div>
            <EditableMoney value={Number(e.amount)} onSave={(v) => run(updateExpense(e.id, { amount: v }))} />
            <button
              className="px-1 text-xs text-slate-400 hover:text-red-600"
              title="Apagar"
              onClick={() => {
                if (confirm("Apagar esta comissão?")) run(deleteExpense(e.id));
              }}
            >
              ✕
            </button>
          </div>
        ))}
        {items.length === 0 && <p className="text-xs text-slate-400">Nenhuma comissão neste mês.</p>}
      </div>

      {adding ? (
        <form onSubmit={save} className="space-y-2 rounded-md border border-slate-200 p-2">
          <input
            autoFocus
            className="input py-1.5"
            placeholder="Para quem? (cliente ou parceiro)"
            list="comissao-favorecidos"
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
          />
          <datalist id="comissao-favorecidos">
            {totals.map((t) => (
              <option key={t.payee} value={t.payee} />
            ))}
          </datalist>
          <div className="flex items-center gap-2">
            <MoneyInput value={amount} onChange={setAmount} className="flex-1" />
            <label className="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
              <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
              já pago
            </label>
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
          <div className="flex items-center gap-2">
            <button className="btn-primary py-1.5 text-xs">Lançar comissão</button>
            <button type="button" className="text-xs text-slate-500" onClick={() => setAdding(false)}>
              cancelar
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between">
          <button className="text-xs text-slate-700 underline" onClick={() => setAdding(true)}>
            + Lançar comissão
          </button>
          <button className="text-xs text-slate-500 hover:text-slate-900" onClick={() => setShowTotals((s) => !s)}>
            {showTotals ? "esconder totais" : "Total por favorecido"}
          </button>
        </div>
      )}

      {showTotals && (
        <div className="rounded-md bg-teal-50/60 border border-teal-100 p-2">
          <p className="text-[11px] font-medium text-teal-800 mb-1">Pago em comissões nos últimos 12 meses</p>
          {totals.length === 0 ? (
            <p className="text-xs text-slate-500">Nada ainda.</p>
          ) : (
            <ul className="space-y-0.5">
              {totals.map((t) => (
                <li key={t.payee} className="flex justify-between text-xs">
                  <span className="text-slate-700">
                    {t.payee} <span className="text-slate-400">({t.count}x)</span>
                  </span>
                  <span className="font-medium text-slate-900">{formatBRL(t.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
