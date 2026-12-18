import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/trocas-e-devolucoes")({
  head: () => ({
    meta: [
      { title: "Trocas e Devoluções — Flor Leve" },
      {
        name: "description",
        content:
          "Saiba como solicitar trocas, devoluções e reembolsos na Flor Leve, incluindo direito de arrependimento e produtos com defeito.",
      },
      { property: "og:title", content: "Trocas e Devoluções — Flor Leve" },
      {
        property: "og:description",
        content:
          "Saiba como solicitar trocas, devoluções e reembolsos na Flor Leve, incluindo direito de arrependimento e produtos com defeito.",
      },
    ],
  }),
  component: TrocasPage,
});

function TrocasPage() {
  return (
    <LegalPage
      title="Trocas e Devoluções"
      intro={[
        "Queremos que sua experiência com a Flor Leve seja tranquila do início ao fim.",
        "Caso seja necessário solicitar uma troca ou devolução, consulte abaixo as principais orientações.",
      ]}
      sections={[
        {
          title: "1. Direito de arrependimento",
          paragraphs: [
            "Você pode solicitar a devolução do produto em até 7 dias corridos a partir do recebimento do pedido, conforme o Código de Defesa do Consumidor. A devolução é grátis: a Flor Leve arca com o custo da postagem de retorno.",
          ],
        },
        {
          title: "2. Condições do produto",
          paragraphs: [
            "Para facilitar a análise da solicitação, recomendamos que o produto seja mantido:",
          ],
          list: [
            "Sem sinais de uso indevido",
            "Com seus acessórios, quando aplicável",
            "Com embalagem e itens recebidos, sempre que possível",
          ],
        },
        {
          title: "3. Produto com defeito",
          paragraphs: [
            "Caso o produto apresente defeito, entre em contato com nosso atendimento informando:",
          ],
          list: [
            "Número do pedido",
            "Nome do produto",
            "Descrição do problema",
            "Fotos ou vídeos que ajudem na análise, quando necessário",
          ],
        },
        {
          title: "4. Produto diferente do pedido",
          paragraphs: [
            "Se você receber um produto diferente daquele que comprou, entre em contato com a Flor Leve assim que identificar o problema.",
            "Após a análise, forneceremos as orientações necessárias para correção do pedido.",
          ],
        },
        {
          title: "5. Produto danificado no transporte",
          paragraphs: [
            "Caso o pedido seja recebido com sinais de avaria, recomendamos registrar fotos ou vídeos do produto e da embalagem.",
            "Essas informações poderão ajudar nossa equipe durante a análise.",
          ],
        },
        {
          title: "6. Reembolso",
          paragraphs: [
            "Aprovada a devolução, o reembolso é feito pelo mesmo meio de pagamento usado no pedido: no Pix, em até 5 dias úteis após o recebimento do produto devolvido; no cartão de crédito, como estorno na fatura, conforme o prazo da operadora.",
          ],
        },
        {
          title: "7. Como solicitar",
          paragraphs: [
            "Para solicitar troca ou devolução, chame no WhatsApp (61) 99912-8290 ou envie um e-mail para contato@florleve.com.br, de segunda a sexta, das 9h às 18h.",
            "Informe o número do pedido e o motivo — a gente te passa as instruções de postagem na hora.",
          ],
          link: { label: "Falar com o atendimento", to: "/contato" },
        },
      ]}
    />
  );
}
