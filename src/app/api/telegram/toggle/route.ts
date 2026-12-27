import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

// Interruptor do Agente Financeiro, acionado pelo CRM (tela de Agentes).
// Protegido pelo mesmo segredo do setup (TELEGRAM_SETUP_SECRET).
function okSecret(req: NextRequest): boolean {
  const s = req.nextUrl.searchParams.get("secret") || req.headers.get("x-bot-secret");
  return Boolean(process.env.TELEGRAM_SETUP_SECRET) && s === process.env.TELEGRAM_SETUP_SECRET;
}

async function estado(db: SupabaseClient): Promise<boolean> {
  const { data } = await db.from("bot_config").select("financeiro_ligado").eq("id", 1).maybeSingle();
  return data ? Boolean((data as { financeiro_ligado?: boolean }).financeiro_ligado) : true;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (!okSecret(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = createServiceClient();
  return NextResponse.json({ ok: true, ligado: await estado(db) });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!okSecret(req)) return NextResponse.json({ ok: false }, { status: 401 });
  let body: { ligado?: boolean } = {};
  try { body = await req.json(); } catch { /* corpo vazio */ }
  const ligado = body.ligado !== false;
  const db = createServiceClient();
  const { error } = await db
    .from("bot_config")
    .upsert({ id: 1, financeiro_ligado: ligado, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, ligado });
}
