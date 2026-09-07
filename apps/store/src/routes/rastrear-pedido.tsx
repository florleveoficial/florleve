import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/rastrear-pedido")({
  head: () => ({
    meta: [
      { title: "Rastrear Pedido — Flor Leve" },
      { name: "description", content: "Acompanhe o status e a entrega do seu pedido Flor Leve." },
      { property: "og:title", content: "Rastrear Pedido — Flor Leve" },
      {
        property: "og:description",
        content: "Acompanhe o status e a entrega do seu pedido Flor Leve.",
      },
    ],
  }),
  component: RastrearPage,
});

function RastrearPage() {
  return (
    <LegalPage
      title="Rastrear Pedido"
      intro={[
        "Acompanhe a entrega do seu pedido Flor Leve com tranquilidade.",
        "Quando o seu pedido for enviado, as informações de rastreio serão disponibilizadas por aqui e pelos nossos canais de atendimento.",
      ]}
      sections={[
        {
          title: "Como acompanhar",
          paragraphs: [
            "Assim que o pedido sair para entrega, você receberá uma atualização com as informações de rastreamento no e-mail cadastrado na sua conta.",
            "Se estiver com o número do pedido em mãos e precisar de ajuda para localizar a entrega, fale com a nossa equipe.",
          ],
        },
        {
          title: "Precisa de ajuda com o seu pedido?",
          paragraphs: [
            "Nossa equipe de atendimento pode verificar o andamento do seu pedido e orientar sobre os próximos passos.",
            "Informe o número do pedido para agilizar o atendimento.",
          ],
          link: { label: "Falar com o atendimento", to: "/contato" },
        },
      ]}
    />
  );
}
