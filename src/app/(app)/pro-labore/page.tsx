"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import MonthPicker from "@/components/MonthPicker";
import { currentMonthRef, formatBRL, formatMonthLabel } from "@/lib/utils";
import { addMonths, useFinanceData } from "@/lib/useFinanceData";
import { computeDre, fatorR, pct, PEOPLE, RETIRADA_KINDS } from "@/lib/finance";
import type { FinanceSettings, Person, RetiradaKind } from "@/types/database";

const FATOR_R_MIN = 0.28;
const INSS_PCT = 0.11;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function toNum(v: string): number {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return isNaN(n) ? 0 : n;
}

export default function ProLaborePage() {
  const supabase = createClient();
  const current = currentMonthRef();

  // Base do simulador: os 12 meses fechados antes do mês atual.
  const hist = useFinanceData(addMonths(current, -12), addMonths(current, -1));

  // Retiradas do mês escolhido
  const [month, setMonth] = useState(current);
  const monthData = useFinanceData(month, month);

  // ---------- formulário de planejamento ----------
  const [form, setForm] = useState<Record<string, string>>({});
  const [savingPlan, setSavingPlan] = useState(false);
  const [planMsg, setPlanMsg] = useState<string | null>(null);

  useEffect(() => {
    const s = hist.settings;
    setForm({
      pro_labore_michael: String(s.pro_labore_michael),
      pro_labore_jamille: String(s.pro_labore_jamille),
      distribuicao_michael: String(s.distribuicao_michael),
      distribuicao_jamille: String(s.distribuicao_jamille),
      faturamento_medio: s.faturamento_medio == null ? "" : String(s.faturamento_medio),
      aliquota_simples: String(s.aliquota_simples),
      reserva_pct: String(s.reserva_pct),
      casa_split_michael_pct: String(s.casa_split_michael_pct),
    });
  }, [hist.settings]);

  const draft: FinanceSettings = {
    id: 1,
    pro_labore_michael: toNum(form.pro_labore_michael ?? "0"),
    pro_labore_jamille: toNum(form.pro_labore_jamille ?? "0"),
    distribuicao_michael: toNum(form.distribuicao_michael ?? "0"),
    distribuicao_jamille: toNum(form.distribuicao_jamille ?? "0"),
    faturamento_medio: form.faturamento_medio ? toNum(form.faturamento_medio) : null,
    aliquota_simples: toNum(form.aliquota_simples ?? "10"),
    reserva_pct: toNum(form.reserva_pct ?? "10"),
    casa_split_michael_pct: toNum(form.casa_split_michael_pct ?? "50"),
  };

  const monthsWithData = useMemo(() => {
    const s = new Set<string>();
    hist.expenses.forEach((e) => s.add(e.month_ref));
    hist.incomes.forEach((i) => s.add(i.month_ref));
    return Math.max(1, s.size);
  }, [hist.expenses, hist.incomes]);

  const sim = useMemo(() => {
    // Usa o faturamento informado à mão, se houver; senão a média lançada no sistema.
    const incomes = draft.faturamento_medio
      ? [
          ...hist.incomes.filter((i) => i.group_type === "michael" || i.group_type === "jamille"),
          {
            id: "manual",
            group_type: "empresa" as const,
            amount: draft.faturamento_medio * monthsWithData,
            income_date: "",
            month_ref: "",
            note: null,
            created_by: null,
            created_at: "",
            updated_at: "",
          },
        ]
      : hist.incomes.filter((i) => i.group_type !== "casa");
    // "Outras rendas da casa" antigas eram, na maioria, dinheiro tirado da Avaner: ficam fora da simulação.
    // Impostos sempre pela alíquota no simulador (mais estável que o DAS lançado mês a mês).
    const expenses = hist.expenses.filter((e) => !(e.group_type === "empresa" && e.dre_line === "impostos"));
    return computeDre({
      expenses,
      incomes,
      retiradas: [],
      settings: draft,
      months: monthsWithData,
      usePlanned: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.expenses, hist.incomes, monthsWithData, JSON.stringify(draft)]);

  const c = sim.company;
  const proLaboreTotal = draft.pro_labore_michael + draft.pro_labore_jamille;
  const fr = fatorR(proLaboreTotal, c.faturamento);

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    setSavingPlan(true);
    setPlanMsg(null);
    const { id: _id, ...payload } = draft;
    const { error } = await supabase.from("finance_settings").upsert({ id: 1, ...payload });
    setSavingPlan(false);
    setPlanMsg(error ? "Não foi possível salvar." : "Planejamento salvo.");
    if (!error) {
      hist.reload();
      monthData.reload();
    }
  }

  // ---------- registrar retirada ----------
  const [person, setPerson] = useState<Person>("michael");
  const [kind, setKind] = useState<RetiradaKind>("pro_labore");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [note, setNote] = useState("");
  const [savingRet, setSavingRet] = useState(false);
  const [retError, setRetError] = useState<string | null>(null);

  function fillPlanned(p: Person, k: RetiradaKind) {
    if (k === "pro_labore") setAmount(String(p === "michael" ? draft.pro_labore_michael : draft.pro_labore_jamille));
    if (k === "distribuicao")
      setAmount(String(p === "michael" ? draft.distribuicao_michael : draft.distribuicao_jamille));
  }

  async function addRetirada(e: React.FormEvent) {
    e.preventDefault();
    const value = toNum(amount);
    if (!value || value <= 0) {
      setRetError("Informe um valor válido.");
      return;
    }
    setSavingRet(true);
    setRetError(null);
    const { error } = await supabase.from("retiradas").insert({
      person,
      kind,
      amount: value,
      withdrawal_date: date,
      note: note || null,
    });
    setSavingRet(false);
    if (error) {
      setRetError("Não foi possível salvar a retirada.");
      return;
    }
    setAmount("");
    setNote("");
    monthData.reload();
  }

  async function deleteRetirada(id: string) {
    if (!confirm("Excluir esta retirada?")) return;
    await supabase.from("retiradas").delete().eq("id", id);
    monthData.reload();
  }

  const field = (key: string, label: string, hint?: string) => (
    <div>
      <label className="label">{label}</label>
      <input
        className="input"
        inputMode="decimal"
        value={form[key] ?? ""}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        placeholder={hint}
      />
    </div>
  );

  const retiradasMes = monthData.retiradas;
  const totalMes = (p: Person) =>
    retiradasMes.filter((r) => r.person === p).reduce((s, r) => s + Number(r.amount), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Pró-labore e retiradas</h1>
        <p className="text-sm text-slate-500">
          Defina quanto cada um tira da Avaner por mês. As contas pessoais passam a ser pagas só com
          esse dinheiro.
        </p>
      </div>

      {hist.error && <p className="text-sm text-red-600">{hist.error}</p>}

      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={savePlan} className="card space-y-4">
          <h2 className="font-medium text-slate-900">Planejamento mensal</h2>
          <div className="grid grid-cols-2 gap-3">
            {field("pro_labore_michael", "Pró-labore Michael (R$)")}
            {field("pro_labore_jamille", "Pró-labore Jamille (R$)")}
            {field("distribuicao_michael", "Distribuição de lucro Michael (R$)")}
            {field("distribuicao_jamille", "Distribuição de lucro Jamille (R$)")}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            {field("faturamento_medio", "Faturamento médio/mês (R$)", "vazio = média do sistema")}
            {field("aliquota_simples", "Alíquota do Simples (%)")}
            {field("reserva_pct", "Reserva da empresa (% do resultado)")}
            {field("casa_split_michael_pct", "Contas da casa: parte do Michael (%)")}
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-primary" disabled={savingPlan}>
              {savingPlan ? "Salvando..." : "Salvar planejamento"}
            </button>
            {planMsg && <span className="text-sm text-slate-500">{planMsg}</span>}
          </div>
          <p className="text-xs text-slate-400">
            Os números ao lado mudam enquanto você digita. Só ficam valendo depois de salvar.
          </p>
        </form>

        <div className="card space-y-3">
          <h2 className="font-medium text-slate-900">A Avaner aguenta? (média por mês)</h2>
          {hist.loading ? (
            <p className="text-sm text-slate-500">Carregando...</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                <SimRow label="Faturamento" v={c.faturamento} color="text-green-700" />
                <SimRow label={`(−) Simples (${draft.aliquota_simples}%)`} v={-c.impostos} />
                <SimRow label="(−) Custos da empresa (média lançada)" v={-c.custosTotal} />
                <SimRow label="= Resultado da operação" v={c.resultadoOperacional} strong />
                <SimRow label="(−) Pró-labores" v={-proLaboreTotal} />
                <SimRow label={`(−) Reserva (${draft.reserva_pct}%)`} v={-c.reserva} />
                <SimRow
                  label="(−) Distribuições"
                  v={-(draft.distribuicao_michael + draft.distribuicao_jamille)}
                />
                <SimRow label="= Sobra na Avaner por mês" v={c.fica} strong />
                <SimRow label="Em 12 meses" v={c.fica * 12} muted />
              </tbody>
            </table>
          )}

          <div
            className={`rounded-lg px-3 py-2 text-sm ${
              fr >= FATOR_R_MIN ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"
            }`}
          >
            <strong>Fator R: {pct(fr)}</strong>{" "}
            {fr >= FATOR_R_MIN
              ? "— os pró-labores somam pelo menos 28% do faturamento."
              : `— abaixo de 28%. Para chegar lá, os pró-labores somados precisam de uns ${formatBRL(
                  c.faturamento * FATOR_R_MIN
                )}/mês.`}
            <span className="block text-xs mt-1 opacity-80">
              No Simples, empresa de serviço que fica abaixo de 28% pode pagar a alíquota maior
              (Anexo V). Confirme com o contador se a Avaner depende disso antes de baixar o
              pró-labore.
            </span>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {sim.people.map((p) => {
          const pl = p.person === "michael" ? draft.pro_labore_michael : draft.pro_labore_jamille;
          const inss = pl * INSS_PCT;
          const liquidoAprox = p.entradas - inss;
          const custoVida = p.saidas;
          const diff = liquidoAprox - custoVida;
          return (
            <div key={p.person} className="card">
              <h2 className="font-medium text-slate-900 mb-2">
                {p.person === "michael" ? "Michael" : "Jamille"}: a retirada cobre o custo de vida?
              </h2>
              <table className="w-full text-sm">
                <tbody>
                  <SimRow label="Pró-labore + distribuição" v={p.entradas} color="text-green-700" />
                  <SimRow label="(−) INSS aproximado (11%, tem teto)" v={-inss} />
                  <SimRow label="= Entra no bolso (aprox., antes do IR)" v={liquidoAprox} strong />
                  <SimRow label="Custo de vida médio (casa + pessoal + investimento)" v={-custoVida} />
                  <SimRow label={diff >= 0 ? "= Sobra" : "= Falta"} v={diff} strong />
                </tbody>
              </table>
            </div>
          );
        })}
      </div>

      <div className="card space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="font-medium text-slate-900">Retiradas feitas</h2>
          <MonthPicker value={month} onChange={setMonth} />
        </div>

        <form onSubmit={addRetirada} className="grid sm:grid-cols-2 md:grid-cols-6 gap-3 items-end">
          <div>
            <label className="label">Quem</label>
            <select
              className="input"
              value={person}
              onChange={(e) => {
                setPerson(e.target.value as Person);
                fillPlanned(e.target.value as Person, kind);
              }}
            >
              {PEOPLE.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label">Tipo</label>
            <select
              className="input"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as RetiradaKind);
                fillPlanned(person, e.target.value as RetiradaKind);
              }}
            >
              {RETIRADA_KINDS.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Valor (R$)</label>
            <input
              className="input"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0,00"
            />
          </div>
          <div>
            <label className="label">Data</label>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary" disabled={savingRet}>
            {savingRet ? "Salvando..." : "Lançar retirada"}
          </button>
          <div className="sm:col-span-2 md:col-span-6">
            <input
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Observação (opcional)"
            />
            {retError && <p className="text-sm text-red-600 mt-1">{retError}</p>}
          </div>
        </form>

        <div className="grid md:grid-cols-2 gap-4">
          {PEOPLE.map((pp) => (
            <div key={pp.key} className="rounded-lg border border-slate-100 p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-slate-800">
                  {pp.label} — {formatMonthLabel(month)}
                </span>
                <span className="text-sm font-semibold text-green-700">{formatBRL(totalMes(pp.key))}</span>
              </div>
              <ul className="space-y-1">
                {retiradasMes
                  .filter((r) => r.person === pp.key)
                  .map((r) => (
                    <li key={r.id} className="flex items-center justify-between text-sm">
                      <span className="text-slate-600">
                        {new Date(r.withdrawal_date + "T00:00:00").toLocaleDateString("pt-BR")} ·{" "}
                        {RETIRADA_KINDS.find((k) => k.key === r.kind)?.label}
                        {r.note ? ` · ${r.note}` : ""}
                      </span>
                      <span className="flex items-center gap-2">
                        {formatBRL(Number(r.amount))}
                        <button onClick={() => deleteRetirada(r.id)} className="text-xs text-red-500">
                          Excluir
                        </button>
                      </span>
                    </li>
                  ))}
                {retiradasMes.filter((r) => r.person === pp.key).length === 0 && (
                  <li className="text-sm text-slate-400">Nenhuma retirada neste mês.</li>
                )}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SimRow({
  label,
  v,
  strong,
  muted,
  color,
}: {
  label: string;
  v: number;
  strong?: boolean;
  muted?: boolean;
  color?: string;
}) {
  const c = color ?? (muted ? "text-slate-400" : strong ? (v >= 0 ? "text-slate-900" : "text-red-600") : "text-slate-700");
  return (
    <tr className={strong ? "border-t border-slate-200" : ""}>
      <td className={`py-1.5 pr-2 ${strong ? "font-semibold text-slate-900" : muted ? "text-slate-400" : "text-slate-600"}`}>
        {label}
      </td>
      <td className={`py-1.5 text-right whitespace-nowrap ${strong ? "font-semibold" : ""} ${c}`}>{formatBRL(v)}</td>
    </tr>
  );
}
