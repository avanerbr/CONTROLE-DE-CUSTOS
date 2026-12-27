import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { enviarPendentes } from "@/lib/viagens-bot";

export const dynamic = "force-dynamic";

function okSecret(req: NextRequest): boolean {
  const s = req.nextUrl.searchParams.get("secret") || req.headers.get("x-bot-secret");
  return Boolean(process.env.VIAGENS_SETUP_SECRET) && s === process.env.VIAGENS_SETUP_SECRET;
}
async function run(req: NextRequest): Promise<NextResponse> {
  if (!okSecret(req)) return NextResponse.json({ ok: false }, { status: 401 });
  const db = createServiceClient();
  const enviados = await enviarPendentes(db);
  return NextResponse.json({ ok: true, enviados });
}
export async function GET(req: NextRequest) { return run(req); }
export async function POST(req: NextRequest) { return run(req); }
