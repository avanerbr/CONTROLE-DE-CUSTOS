"use client";

import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/utils";

export interface EvolutionPoint {
  label: string;
  faturamento: number;
  despesas: number;
  lucro: number;
}

/** Linhas por mês: faturamento, despesas da Avaner (com pró-labore) e lucro. */
export default function EvolutionChart({ data }: { data: EvolutionPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => v.toLocaleString("pt-BR", { notation: "compact" })} />
        <Tooltip formatter={(value: number) => formatBRL(value)} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="#94a3b8" />
        <Line type="monotone" dataKey="faturamento" name="Faturamento" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="despesas" name="Despesas + pró-labore" stroke="#dc2626" strokeWidth={2.5} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="lucro" name="Lucro" stroke="#0f172a" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
