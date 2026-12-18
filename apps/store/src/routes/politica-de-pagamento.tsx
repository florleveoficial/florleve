import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/politica-de-pagamento")({
  head: () => ({
    meta: [
      { title: "Política de Pagamento — Flor Leve" },
      {
        name: "description",
        content:
          "Formas de pagamento da Flor Leve: Pix com 5% OFF e cartão de crédito em até 12x, com segurança no checkout.",
      },
      { property: "og:title", content: "Política de Pagamento — Flor Leve" },
      {
        property: "og:description",
        content:
          "Formas de pagamento da Flor Leve: Pix, cartão de crédito e boleto, com segurança e parcelamento no checkout.",
      },
    ],
  }),
  component: PagamentoPage,
});

function PagamentoPage() {
  return (
    <LegalPage
      title="Política de Pagamento"
      intro={["Na Flor Leve, buscamos oferecer formas de pagamento práticas e seguras."]}
      sections={[
        {
          title: "1. Formas de pagamento",
          paragraphs: ["Você pode pagar na Flor Leve com:"],
          list: ["Pix, com 5% de desconto", "Cartão de crédito em até 12x"],
        },
        {
          title: "2. Cartão de crédito",
          paragraphs: [
            "Aceitamos os principais cartões de crédito, em até 12x.",
            "As opções de parcelamento são exibidas durante a compra, antes da confirmação.",
            "A aprovação depende da análise realizada pela instituição responsável pelo pagamento.",
          ],
        },
        {
          title: "3. Pix",
          paragraphs: [
            "Pagando via Pix, você ganha 5% de desconto sobre o valor do pedido.",
            "É só seguir as instruções apresentadas no checkout; o pedido é confirmado assim que o pagamento é identificado.",
          ],
        },
        {
          title: "4. Segurança",
          paragraphs: [
            "A Flor Leve não armazena dados completos de cartão diretamente no código do site.",
            "As transações são processadas através de plataformas de pagamento seguras e apropriadas.",
          ],
        },
        {
          title: "5. Pagamento não aprovado",
          paragraphs: [
            "Caso o pagamento não seja aprovado, o cliente poderá tentar novamente utilizando outra forma disponível.",
          ],
        },
        {
          title: "6. Alterações de preço",
          paragraphs: [
            "O preço válido será aquele exibido no momento da conclusão do pedido, considerando eventuais descontos e promoções aplicáveis.",
          ],
        },
      ]}
    />
  );
}
