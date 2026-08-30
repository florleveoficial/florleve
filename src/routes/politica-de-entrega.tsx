import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";

export const Route = createFileRoute("/politica-de-entrega")({
  head: () => ({
    meta: [
      { title: "Política de Entrega — Flor Leve" },
      {
        name: "description",
        content:
          "Como funciona a entrega dos pedidos Flor Leve: prazos, rastreamento, frete, tentativas de entrega e endereço.",
      },
      { property: "og:title", content: "Política de Entrega — Flor Leve" },
      {
        property: "og:description",
        content:
          "Como funciona a entrega dos pedidos Flor Leve: prazos, rastreamento, frete, tentativas de entrega e endereço.",
      },
    ],
  }),
  component: EntregaPage,
});

function EntregaPage() {
  return (
    <LegalPage
      title="Política de Entrega"
      intro={[
        "A Flor Leve trabalha para que seus pedidos sejam enviados e entregues com segurança.",
        "Confira abaixo como funciona nosso processo de entrega.",
      ]}
      sections={[
        {
          title: "1. Endereço de entrega",
          paragraphs: [
            "É responsabilidade do cliente preencher corretamente as informações de entrega.",
            "Antes de finalizar a compra, confirme:",
          ],
          list: [
            "Nome do destinatário",
            "Rua",
            "Número",
            "Complemento",
            "Bairro",
            "Cidade",
            "Estado",
            "CEP",
            "Telefone de contato",
          ],
        },
        {
          title: "2. Prazo de entrega",
          paragraphs: [
            "O prazo estimado de entrega será apresentado ao cliente durante a compra ou após a confirmação do pedido.",
            "O prazo poderá variar conforme:",
          ],
          list: [
            "CEP",
            "Produto adquirido",
            "Transportadora",
            "Forma de envio",
            "Períodos de maior movimentação",
            "Fatores externos que possam afetar o transporte",
          ],
        },
        {
          title: "3. Processamento do pedido",
          paragraphs: [
            "Após a confirmação do pagamento, o pedido passará pelas etapas necessárias de processamento e preparação para envio.",
            "O cliente poderá receber atualizações sobre o andamento do pedido.",
          ],
        },
        {
          title: "4. Rastreamento",
          paragraphs: [
            "Quando houver código ou sistema de rastreamento disponível, o cliente poderá acompanhar o pedido pela página de rastreio.",
          ],
          link: { label: "Rastrear Pedido", to: "/rastrear-pedido" },
        },
        {
          title: "5. Frete",
          paragraphs: [
            "Quando a Flor Leve oferecer campanhas de frete grátis, as condições aplicáveis serão apresentadas de forma clara durante a compra.",
          ],
        },
        {
          title: "6. Atrasos",
          paragraphs: [
            "Alguns atrasos podem ocorrer por motivos externos, incluindo situações relacionadas à transportadora, condições climáticas, períodos de grande volume de entregas ou dificuldades de acesso ao endereço.",
            "Caso o pedido ultrapasse significativamente a previsão informada, o cliente poderá entrar em contato com nosso atendimento.",
          ],
        },
        {
          title: "7. Tentativas de entrega",
          paragraphs: [
            "A transportadora poderá realizar tentativas de entrega conforme suas próprias regras.",
            "É importante que exista uma pessoa disponível para receber a encomenda no endereço informado.",
          ],
        },
        {
          title: "8. Endereço incorreto",
          paragraphs: [
            "Pedidos enviados para endereços preenchidos incorretamente poderão sofrer atrasos ou retornar ao remetente.",
            "Caso perceba algum erro logo após realizar a compra, entre em contato com o atendimento o mais rápido possível.",
          ],
          link: { label: "Falar com o atendimento", to: "/contato" },
        },
        {
          title: "9. Pedido marcado como entregue",
          paragraphs: [
            "Caso o rastreamento indique que o pedido foi entregue e você não o tenha localizado, recomendamos verificar inicialmente:",
          ],
          list: [
            "Pessoas que residem no endereço",
            "Porteiro ou recepção",
            "Vizinhos",
            "Local seguro eventualmente utilizado pela transportadora",
          ],
        },
      ]}
    />
  );
}
