import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/termos-de-uso")({
  head: () => ({
    meta: [
      { title: "Termos de Uso — Flor Leve" },
      {
        name: "description",
        content:
          "Condições de utilização do site Flor Leve: navegação, cadastro, compras, produtos e atendimento.",
      },
      { property: "og:title", content: "Termos de Uso — Flor Leve" },
      {
        property: "og:description",
        content:
          "Condições de utilização do site Flor Leve: navegação, cadastro, compras, produtos e atendimento.",
      },
    ],
  }),
  component: TermosPage,
});

function TermosPage() {
  return (
    <LegalPage
      title="Termos de Uso"
      intro={[
        "Bem-vindo à Flor Leve.",
        "Estes Termos de Uso estabelecem as condições para utilização do nosso site, navegação, cadastro e realização de compras.",
        "Ao acessar ou utilizar a Flor Leve, você declara estar de acordo com estes termos.",
      ]}
      sections={[
        {
          title: "1. Sobre a Flor Leve",
          paragraphs: [
            "A Flor Leve é uma loja online voltada para produtos de beleza, autocuidado, organização, acessórios e itens pensados para trazer mais praticidade para o dia a dia.",
            "Nosso objetivo é proporcionar uma experiência de compra simples, segura e agradável.",
          ],
        },
        {
          title: "2. Uso do site",
          paragraphs: [
            "O cliente se compromete a utilizar o site de forma lícita e responsável.",
            "Não é permitido tentar prejudicar o funcionamento da plataforma, acessar áreas restritas sem autorização ou utilizar informações do site de maneira fraudulenta.",
          ],
        },
        {
          title: "3. Cadastro do cliente",
          paragraphs: [
            "Algumas funcionalidades podem exigir a criação de uma conta.",
            "O cliente é responsável pelas informações fornecidas e deve mantê-las corretas e atualizadas.",
            "O acesso à conta é pessoal e não deve ser compartilhado com terceiros.",
          ],
        },
        {
          title: "4. Produtos",
          paragraphs: [
            "Buscamos apresentar descrições, características, preços e imagens dos produtos da forma mais clara possível.",
            "Pequenas diferenças de tonalidade podem ocorrer de acordo com a tela utilizada pelo cliente.",
            "A disponibilidade dos produtos pode mudar sem aviso prévio.",
          ],
        },
        {
          title: "5. Preços e promoções",
          paragraphs: [
            "Os valores apresentados no site são informados em reais (R$).",
            "Promoções e descontos podem possuir condições e períodos específicos.",
            "A Flor Leve poderá encerrar ou alterar campanhas promocionais respeitando os pedidos já confirmados.",
          ],
        },
        {
          title: "6. Pedidos",
          paragraphs: [
            "O pedido será considerado confirmado após a aprovação do pagamento.",
            "Caso seja identificado algum problema relacionado ao estoque, pagamento ou dados do pedido, entraremos em contato com o cliente.",
          ],
        },
        {
          title: "7. Propriedade intelectual",
          paragraphs: [
            "A marca Flor Leve, identidade visual, textos, elementos gráficos e demais conteúdos próprios disponibilizados no site não podem ser utilizados comercialmente sem autorização.",
          ],
        },
        {
          title: "8. Alterações",
          paragraphs: [
            "Estes Termos de Uso poderão ser atualizados sempre que necessário para acompanhar alterações no funcionamento da loja ou na legislação aplicável.",
          ],
        },
        {
          title: "9. Atendimento",
          paragraphs: [
            "Caso tenha alguma dúvida sobre estes termos, entre em contato através dos canais oficiais de atendimento disponibilizados no site da Flor Leve.",
          ],
          link: { label: "Ir para a página de Contato", to: "/contato" },
        },
      ]}
    />
  );
}
