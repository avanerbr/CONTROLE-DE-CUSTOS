"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import MonthPicker from "@/components/MonthPicker";
import { EditableMoney, StepHeader } from "@/components/ui";
import { currentMonthRef, formatBRL, formatMonthLabel } from "@/lib/utils";
import { useMonthData } from "@/lib/useFinanceData";
import { INCOME_SOURCES, PEOPLE, parseMoney } from "@/lib/finance";
import type { IncomeGroupType, IncomeView } from "@/types/database";

function todayIn(month: string) {
  return month === currentMonthRef() ? new Date().toISOString().slice(0, 10) : month;
}

export default function FaturamentoPage() {
  const supabase = createClient();
  const [month, setMonth] = useState(currentMonthRef());
  const { incomes, settings, loading, error, reload } = useMonthData(month);

  const [source, setSource] = useState(INCOME_SOURCES[0]);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const avaner = incomes.filter((i) => i.group_type === "empresa");
  const outras = incomes.filter((i) => i.group_type === "michael" || i.group_type === "jamille");
  const antigas = incomes.filter((i) => i.group_type === "casa");
  const total = avaner.reduce((s, i) => s + Number(i.amount), 0);
  const media = Number(settings.faturamento_medio ?? 0);

  async function add(group: IncomeGroupType, value: number, src: string | null, obs: string) {
    if (value <= 0) {
      setMsg("Informe um valor.");
      return false;
    }
    setSaving(true);
    const { error } = await supabase.from("incomes").insert({
      group_type: group,
      amount: value,
      income_date: todayIn(month),
      source: src,
      note: obs || null,
    });
    setSaving(false);
    if (error) {
      setMsg("Não foi possível salvar.");
      return false;
    }
    setMsg(null);
    reload();
    return true;
  }

  async function update(id: string, patch: Partial<Pick<IncomeView, "amount" | "group_type">>) {
    await supabase.from("incomes").update(patch).eq("id", id);
    reload();
  }

  async function remove(id: string) {
    if (!confirm("Apagar esta entrada?")) return;
    await supabase.from("incomes").delete().eq("id", id);
    reload();
  }

  return (
    <div className="space-y-6">
      <StepHeader
        step={1}
        title="Faturamento da Avaner"
        subtitle="Tudo começa aqui: lance o que a Avaner recebeu no mês (comissões Yamaha, HS...). Pró-labore não entra aqui — ele sai da Avaner no passo 2."
        right={<MonthPicker value={month} onChange={setMonth} />}
        next={{ href: "/empresa", label: "Passo 2: Avaner" }}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid md:grid-cols-3 gap-4">
        <div className="card md:col-span-1">
          <p className="text-xs font-medium text-slate-500">Faturou em {formatMonthLabel(month)}</p>
          <p className="text-3xl font-semibold text-green-700 mt-1">{formatBRL(total)}</p>
          {media > 0 && (
            <p className="text-xs text-slate-500 mt-2">
              Média de referência: {formatBRL(media)}/mês{" "}
              {total > 0 && (
                <span className={total >= media ? "text-green-700" : "text-amber-700"}>
                  ({total >= media ? "acima" : "abaixo"} da média)
                </span>
              )}
            </p>
          )}
        </div>

        <form
          className="card md:col-span-2 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await add("empresa", parseMoney(amount), source, note)) {
              setAmount("");
              setNote("");
            }
          }}
        >
          <p className="text-sm font-medium text-slate-900">Lançar entrada</p>
          <div className="flex flex-wrap gap-2">
            {INCOME_SOURCES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSource(s)}
                className={`px-3 py-1.5 rounded-lg text-sm border ${
                  source === s ? "bg-slate-900 text-white border-slate-900" : "border-slate-200 text-slate-600"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="grid sm:grid-cols-3 gap-2">
            <input
              className="input"
              inputMode="decimal"
              placeholder="Valor R$"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <input
              className="input sm:col-span-2"
              placeholder="Observação (ex.: comissão grupo 11.000)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-3">
            <button className="btn-primary" disabled={saving}>
              {saving ? "Salvando..." : "Adicionar"}
            </button>
            {msg && <span className="text-sm text-red-600">{msg}</span>}
          </div>
        </form>
      </div>

      <div className="card">
        <p className="text-sm font-medium text-slate-900 mb-3">Entradas do mês</p>
        {loading ? (
          <p className="text-sm text-slate-500">Carregando...</p>
        ) : avaner.length === 0 ? (
          <p className="text-sm text-slate-400">Nenhuma entrada lançada em {formatMonthLabel(month)}.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {avaner.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm text-slate-800">
                    {i.source ?? "Entrada"}
                    {i.note ? <span className="text-slate-400"> · {i.note}</span> : null}
                  </p>
                  <p className="text-xs text-slate-400">
                    {new Date(i.income_date + "T00:00:00").toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <EditableMoney value={Number(i.amount)} onSave={(v) => update(i.id, { amount: v })} className="text-green-700" />
                  <button onClick={() => remove(i.id)} className="text-xs text-slate-400 hover:text-red-600">
                    apagar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {antigas.length > 0 && (
        <div className="card border-amber-200 bg-amber-50/40">
          <p className="text-sm font-medium text-amber-800">Entradas antigas sem dono — de quem é?</p>
          <p className="text-xs text-slate-600 mb-3">
            No formato antigo essas entradas eram “Casa”. Diga se foi faturamento da Avaner ou dinheiro de
            fora para o Michael ou a Jamille.
          </p>
          <ul className="space-y-2">
            {antigas.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 flex-wrap bg-white rounded-lg border border-amber-100 px-3 py-2">
                <span className="text-sm">
                  {formatBRL(Number(i.amount))}
                  {i.note ? <span className="text-slate-400"> · {i.note}</span> : null}
                </span>
                <span className="flex gap-1.5">
                  <button className="btn-secondary py-1 text-xs" onClick={() => update(i.id, { group_type: "empresa" })}>
                    Avaner
                  </button>
                  <button className="btn-secondary py-1 text-xs" onClick={() => update(i.id, { group_type: "michael" })}>
                    Michael
                  </button>
                  <button className="btn-secondary py-1 text-xs" onClick={() => update(i.id, { group_type: "jamille" })}>
                    Jamille
                  </button>
                  <button className="text-xs text-slate-400 hover:text-red-600 px-1" onClick={() => remove(i.id)}>
                    apagar
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <OutrasEntradas items={outras} onAdd={add} onUpdate={update} onRemove={remove} />
    </div>
  );
}

function OutrasEntradas({
  items,
  onAdd,
  onUpdate,
  onRemove,
}: {
  items: IncomeView[];
  onAdd: (g: IncomeGroupType, v: number, src: string | null, obs: string) => Promise<boolean>;
  onUpdate: (id: string, patch: { amount: number }) => void;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<"michael" | "jamille">("michael");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  return (
    <details className="card" open={items.length > 0 || open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="text-sm font-medium text-slate-900 cursor-pointer">
        Outras entradas (dinheiro que não vem da Avaner)
      </summary>
      <p className="text-xs text-slate-500 mt-1 mb-3">Ex.: aluguel recebido, venda de algo pessoal. Entra direto para a pessoa.</p>
      <ul className="divide-y divide-slate-100 mb-3">
        {items.map((i) => (
          <li key={i.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              {PEOPLE.find((p) => p.key === i.group_type)?.label}
              {i.note ? <span className="text-slate-400"> · {i.note}</span> : null}
            </span>
            <span className="flex items-center gap-2">
              <EditableMoney value={Number(i.amount)} onSave={(v) => onUpdate(i.id, { amount: v })} />
              <button onClick={() => onRemove(i.id)} className="text-xs text-slate-400 hover:text-red-600">
                apagar
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="grid sm:grid-cols-4 gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await onAdd(who, parseMoney(amount), null, note)) {
            setAmount("");
            setNote("");
          }
        }}
      >
        <select className="input" value={who} onChange={(e) => setWho(e.target.value as "michael" | "jamille")}>
          {PEOPLE.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>
        <input className="input" inputMode="decimal" placeholder="Valor R$" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className="input" placeholder="O que é?" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn-secondary">Adicionar</button>
      </form>
    </details>
  );
}
