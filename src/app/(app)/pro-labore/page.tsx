import { redirect } from "next/navigation";

// Tela antiga: agora faz parte do fluxo em passos.
export default function Page() {
  redirect("/empresa");
}
