import { useState } from "react";
import pb from "@/lib/pocketbase/client";

type Report = {
  entitlement?: string;
  state: string;
  amountCents?: number;
  periods?: { date: string; status: string; paid: boolean }[];
  invoice?: string;
  trialUntil?: string;
  subscriptionStatus?: string;
};
const labels: Record<string, string> = {
  linked: "Assinatura vinculada",
  inactive: "Recorrência interrompida",
  review: "Revisão financeira pendente",
  price_pending: "Aguardando definição da mensalidade",
  configuration_pending: "Configuração do servidor pendente",
  unlinked: "Sem vínculo local. Consulte o Asaas antes de criar uma assinatura.",
  reconcile: "Confira a assinatura no Asaas antes de tentar novamente.",
  existing_subscription: "Já existe uma assinatura para este cliente.",
  due_pending: "Aguardando mensalidade em aberto para este mês.",
  forbidden: "Acesso restrito à conta de teste.",
  disabled: "Integração desligada.",
};
export default function AsaasSandbox() {
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  async function run(action: string) {
    setBusy(true);
    try {
      setReport(
        await pb.send<Report>("/backend/v1/asaas/borali/" + action, { method: "POST", body: {} }),
      );
    } catch (error) {
      const code = (error as { response?: Report }).response?.state;
      setReport({ state: code || "reconcile" });
    } finally {
      setBusy(false);
    }
  }
  const href = report?.invoice;
  return (
    <section className="rounded-lg border p-4 space-y-3 text-sm">
      <h3 className="font-semibold">Asaas · Ambiente de testes</h3>
      <p>Somente dados fictícios. Nenhum pagamento real.</p>
      <button type="button" disabled={busy} className="underline" onClick={() => run("sync")}>
        {busy ? "Consultando…" : "Consultar assinatura"}
      </button>
      {report && (
        <div aria-live="polite" className="space-y-2">
          <p>{labels[report.state] || "Consulta indisponível"}</p>
          {report.entitlement === "active" && <p>Acesso de teste ativo</p>}
          {report.entitlement === "trial" && <p>Período gratuito de teste</p>}
          {report.amountCents && (
            <p>
              {(report.amountCents / 100).toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}{" "}
              por mês
            </p>
          )}
          {report.trialUntil && (
            <p>
              Primeiro vencimento após 30 dias em {report.trialUntil.split("-").reverse().join("/")}
            </p>
          )}
          {report.periods?.map((p) => (
            <p key={p.date}>
              {p.date.split("-").reverse().join("/")} · {p.paid ? "Pagamento confirmado" : p.status}
            </p>
          ))}
          {report.state === "unlinked" && (
            <button
              type="button"
              disabled={busy}
              className="underline"
              onClick={() => run("subscribe")}
            >
              Criar assinatura de teste no cartão
            </button>
          )}
          {report.state === "linked" &&
            href &&
            /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/.test(href) && (
              <a className="underline" href={href} target="_blank" rel="noreferrer">
                Abrir fatura de teste
              </a>
            )}
        </div>
      )}
    </section>
  );
}
