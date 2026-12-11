"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import MonthPicker from "@/components/MonthPicker";
import Toggle from "@/components/Toggle";
import { currentMonthRef, formatBRL, formatMonthLabel } from "@/lib/utils";
import { addMonths, useFinanceData } from "@/lib/useFinanceData";
import { computeDre, pct, type PersonDre } from "@/lib/finance";

type Mode = "mes" | "media";

export default function DrePage() {
  const [mode, setMode] = useState<Mode>("mes");
  const [month, setMonth] = useState(currentMonthRef());
  const [planned, setPlanned] = useState(false);

  const current = currentMonthRef();
  const from = mode === "mes" ? month : addMonths(current, -12);
  const to = mode === "mes" ? month : addMonths(current, -1);

  const { expenses, incomes, retiradas, settings, loading, error } = useFinanceData(from, to);

  // Na média, divide só pelos meses que têm algum lançamento (evita "média" puxada por meses vazios).
  const monthsWithData = useMemo(() => {
    const s = new Set<string>();
    expenses.forEach((e) => s.add(e.month_ref));
    incomes.forEach((i) => s.add(i.month_ref));
    return Math.max(1, s.size);
  }, [expenses, incomes]);

  const usePlanned = planned;

  const { company, people } = useMemo(
    () =>
      computeDre({
        expenses,
        incomes,
        retiradas,
        settings,
        months: mode === "mes" ? 1 : monthsWithData,
        usePlanned,
      }),
    [expenses, incomes, retiradas, settings, mode, monthsWithData, usePlanned]
  );

  const fat = company.faturamento;
  const share = (v: number) => (fat > 0 ? pct(v / fat) : "—");

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Resultado (DRE)</h1>
          <p className="text-sm text-slate-500">
            O que a Avaner fatura, gasta e quanto pode ir para vocês, separado do pessoal de cada um.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Toggle
            options={[
              { key: "mes", label: "Um mês" },
              { key: "media", label: "Média 12 meses" },
            ]}
            value={mode}
            onChange={(v) => setMode(v as Mode)}
          />
          {mode === "mes" && <MonthPicker value={month} onChange={setMonth} />}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap text-sm">
        <span className="text-slate-500">Pró-labore e distribuição:</span>
        <Toggle
          options={[
            { key: "real", label: "O que foi retirado" },
            { key: "plan", label: "O que foi planejado" },
          ]}
          value={planned ? "plan" : "real"}
          onChange={(v) => setPlanned(v === "plan")}
        />
        {mode === "media" && (
          <span className="text-xs text-slate-400">
            Média de {monthsWithData} mês(es) com lançamentos, de {formatMonthLabel(from)} a{" "}
            {formatMonthLabel(to)}.
          </span>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : (
        <>
          {(company.pessoalPagoPelaEmpresa > 0 || company.devendoReembolso > 0) && (
            <div className="grid md:grid-cols-2 gap-4">
              {company.pessoalPagoPelaEmpresa > 0 && (
                <div className="card border-red-200 bg-red-50/40">
                  <p className="text-sm font-medium text-red-700">⚠ Conta pessoal paga pela Avaner</p>
                  <p className="text-2xl font-semibold text-red-700 mt-1">
                    {formatBRL(company.pessoalPagoPelaEmpresa)}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    Isso é mistura de PF com PJ. Na prática, conta como retirada de vocês. O certo é
                    pagar com o pró-labore.
                  </p>
                </div>
              )}
              {company.devendoReembolso > 0 && (
                <div className="card border-amber-200 bg-amber-50/40">
                  <p className="text-sm font-medium text-amber-700">
                    Gasto da Avaner pago com dinheiro pessoal
                  </p>
                  <p className="text-2xl font-semibold text-amber-700 mt-1">
                    {formatBRL(company.devendoReembolso)}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    A Avaner deve devolver esse valor. Quando devolver, marque como reembolsado em{" "}
                    <Link href="/despesas" className="underline">
                      Despesas
                    </Link>{" "}
                    e lance a retirada como “Reembolso” em{" "}
                    <Link href="/pro-labore" className="underline">
                      Pró-labore
                    </Link>
                    .
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="card">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-medium text-slate-900">Avaner (empresa)</h2>
              <span className="text-xs text-slate-400">% do faturamento</span>
            </div>
            <table className="w-full text-sm">
              <tbody>
                <Row label="Faturamento" value={fat} strong color="text-green-700" />
                <Row
                  label={company.impostosEstimado ? "(−) Impostos — estimado pela alíquota" : "(−) Impostos"}
                  value={-company.impostos}
                  extra={share(company.impostos)}
                />
                {company.custos
                  .filter((c) => c.value > 0)
                  .map((c) => (
                    <Row key={c.key} label={`(−) ${c.label}`} value={-c.value} extra={share(c.value)} />
                  ))}
                <Row
                  label="= Resultado da operação"
                  value={company.resultadoOperacional}
                  strong
                  divider
                  extra={share(company.resultadoOperacional)}
                />
                <Row label="(−) Pró-labore Michael" value={-company.proLabore.michael} />
                <Row label="(−) Pró-labore Jamille" value={-company.proLabore.jamille} />
                <Row
                  label={`(−) Reserva da empresa (${Number(settings.reserva_pct)}%)`}
                  value={-company.reserva}
                />
                <Row
                  label="= Lucro que pode ser distribuído"
                  value={company.lucroDisponivel}
                  strong
                  divider
                />
                <Row label="(−) Distribuição Michael" value={-company.distribuicao.michael} />
                <Row label="(−) Distribuição Jamille" value={-company.distribuicao.jamille} />
                <Row
                  label="= Fica na Avaner (caixa para crescer)"
                  value={company.fica}
                  strong
                  divider
                />
              </tbody>
            </table>
            {fat === 0 && (
              <p className="text-xs text-amber-700 mt-3">
                Nenhum faturamento lançado neste período. Lance as entradas em{" "}
                <Link href="/faturamento" className="underline">
                  Faturamento
                </Link>{" "}
                para o resultado fazer sentido.
              </p>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {people.map((p) => (
              <PersonCard key={p.person} p={p} split={Number(settings.casa_split_michael_pct)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function PersonCard({ p, split }: { p: PersonDre; split: number }) {
  const name = p.person === "michael" ? "Michael" : "Jamille";
  const casaPct = p.person === "michael" ? split : 100 - split;
  return (
    <div className="card">
      <h2 className="font-medium text-slate-900 mb-3">{name} (pessoa física)</h2>
      <table className="w-full text-sm">
        <tbody>
          <Row label="Pró-labore" value={p.proLabore} color="text-green-700" />
          <Row label="Distribuição de lucro" value={p.distribuicao} color="text-green-700" />
          {p.reembolsos > 0 && <Row label="Reembolsos recebidos" value={p.reembolsos} color="text-green-700" />}
          {p.outrasRendas > 0 && <Row label="Outras rendas" value={p.outrasRendas} color="text-green-700" />}
          <Row label="= Entradas" value={p.entradas} strong divider />
          <Row label={`(−) Parte das contas da casa (${casaPct}%)`} value={-p.parteCasa} />
          <Row label="(−) Gastos pessoais e cartão" value={-p.pessoal} />
          <Row label={`(−) Investimentos (${casaPct}%)`} value={-p.investimentos} />
          <Row label="= Sobra no mês" value={p.sobra} strong divider />
        </tbody>
      </table>
      <p className="text-xs text-slate-400 mt-2">
        Impostos do pró-labore (INSS e IR) não estão descontados aqui: confira o líquido no
        holerite do contador.
      </p>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  divider,
  extra,
  color,
}: {
  label: string;
  value: number;
  strong?: boolean;
  divider?: boolean;
  extra?: string;
  color?: string;
}) {
  const c = color ?? (strong ? (value >= 0 ? "text-slate-900" : "text-red-600") : "text-slate-700");
  return (
    <tr className={divider ? "border-t border-slate-200" : ""}>
      <td className={`py-1.5 pr-2 ${strong ? "font-semibold text-slate-900" : "text-slate-600"}`}>{label}</td>
      <td className={`py-1.5 text-right whitespace-nowrap ${strong ? "font-semibold" : ""} ${c}`}>
        {formatBRL(value)}
      </td>
      <td className="py-1.5 pl-3 text-right text-xs text-slate-400 w-16">{extra ?? ""}</td>
    </tr>
  );
}
