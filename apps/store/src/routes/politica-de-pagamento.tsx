import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/politica-de-pagamento")({
  head: () => ({
    meta: [
      { title: "Política de Pagamento — Flor Leve" },
      {
        name: "description",
        content:
          "Formas de pagamento da Flor Leve: Pix, cartão de crédito e boleto, com segurança e parcelamento no checkout.",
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
          paragraphs: ["A loja poderá disponibilizar opções como:"],
          list: ["Pix", "Cartão de crédito", "Boleto bancário"],
        },
        {
          title: "2. Cartão de crédito",
          paragraphs: [
            "Quando disponível, o cliente poderá utilizar cartões aceitos pelo provedor de pagamento integrado à Flor Leve.",
            "As opções de parcelamento serão exibidas durante a compra.",
            "A aprovação depende da análise realizada pela instituição responsável pelo pagamento.",
          ],
        },
        {
          title: "3. Pix",
          paragraphs: [
            "Pedidos pagos via Pix deverão seguir as instruções apresentadas no checkout.",
            "O pedido será confirmado após a identificação do pagamento.",
          ],
        },
        {
          title: "4. Boleto",
          paragraphs: [
            "Quando o pagamento por boleto estiver disponível, o vencimento será informado durante a compra.",
            "O processamento poderá levar algum tempo após a realização do pagamento.",
          ],
        },
        {
          title: "5. Segurança",
          paragraphs: [
            "A Flor Leve não armazena dados completos de cartão diretamente no código do site.",
            "As transações são processadas através de plataformas de pagamento seguras e apropriadas.",
          ],
        },
        {
          title: "6. Pagamento não aprovado",
          paragraphs: [
            "Caso o pagamento não seja aprovado, o cliente poderá tentar novamente utilizando outra forma disponível.",
          ],
        },
        {
          title: "7. Alterações de preço",
          paragraphs: [
            "O preço válido será aquele exibido no momento da conclusão do pedido, considerando eventuais descontos e promoções aplicáveis.",
          ],
        },
      ]}
    />
  );
}
