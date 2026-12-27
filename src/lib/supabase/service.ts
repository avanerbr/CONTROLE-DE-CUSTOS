import { createClient } from "@supabase/supabase-js";

// Cliente com service role: SÓ no servidor (webhook do bot). Ignora o RLS,
// então pode ler/gravar direto. Nunca usar no navegador.
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
