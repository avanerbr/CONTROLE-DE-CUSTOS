import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

// Ponte de envio do Diretor de Lançamento.
// Manda a cobrança de cada pessoa pelo bot DEDICADO do lançamento (token próprio),
// separado do Avaner Financeiro. Só o Diretor chama (segredo compartilhado).
const TOKEN = () => process.env.LANCAMENTO_BOT_TOKEN || "";

async function enviar(chatId: number, texto: string): Promise<boolean> {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: texto, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  return r.ok;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const segredo = process.env.DIRETOR_SECRET;
  if (!segredo || req.headers.get("x-diretor-secret") !== segredo) {
    return NextResponse.json({ ok: false, erro: "nao autorizado" }, { status: 401 });
  }
  if (!TOKEN()) {
    return NextResponse.json({ ok: false, erro: "LANCAMENTO_BOT_TOKEN nao configurado" }, { status: 500 });
  }
  let body: { person?: string; chat_id?: number; texto?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, erro: "json invalido" }, { status: 400 }); }
  const texto = (body.texto || "").trim();
  if (!texto) return NextResponse.json({ ok: false, erro: "texto vazio" }, { status: 400 });

  const db = createServiceClient();
  let chatIds: number[] = [];
  if (body.chat_id) {
    chatIds = [body.chat_id];
  } else if (body.person) {
    const { data } = await db.from("telegram_chats").select("chat_id,allowed").eq("person", body.person);
    chatIds = ((data || []) as Array<{ chat_id: number; allowed: boolean }>).filter(c => c.allowed).map(c => c.chat_id);
  }
  if (!chatIds.length) return NextResponse.json({ ok: false, erro: "nenhum destinatario liberado" }, { status: 404 });

  let enviados = 0; const falhas: number[] = [];
  for (const cid of chatIds) { if (await enviar(cid, texto)) enviados++; else falhas.push(cid); }
  return NextResponse.json({ ok: enviados > 0, enviados, falhas });
}
