import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@florleve/shared/components/LegalPage";

export const Route = createFileRoute("/politica-de-privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade — Flor Leve" },
      {
        name: "description",
        content:
          "Como a Flor Leve coleta, utiliza e protege seus dados pessoais durante a navegação e as compras.",
      },
      { property: "og:title", content: "Política de Privacidade — Flor Leve" },
      {
        property: "og:description",
        content:
          "Como a Flor Leve coleta, utiliza e protege seus dados pessoais durante a navegação e as compras.",
      },
    ],
  }),
  component: PrivacidadePage,
});

function PrivacidadePage() {
  return (
    <LegalPage
      title="Política de Privacidade"
      intro={[
        "A sua privacidade é importante para a Flor Leve.",
        "Esta Política de Privacidade explica de forma transparente como determinadas informações poderão ser utilizadas durante sua experiência em nosso site.",
      ]}
      sections={[
        {
          title: "1. Informações fornecidas pelo cliente",
          paragraphs: ["Durante o uso da Flor Leve, poderão ser solicitadas informações como:"],
          list: [
            "Nome",
            "E-mail",
            "Telefone",
            "Endereço de entrega",
            "Dados necessários para processamento do pedido",
            "Informações fornecidas durante o atendimento",
            "Dados utilizados para criação da conta",
          ],
        },
        {
          title: "2. Login com Google",
          paragraphs: [
            "Quando o cliente optar por utilizar a função Continuar com Google, o sistema utilizará os dados autorizados pelo próprio cliente para realizar a autenticação.",
            "Não solicitamos permissões desnecessárias da conta Google.",
          ],
        },
        {
          title: "3. Finalidade dos dados",
          paragraphs: ["As informações poderão ser utilizadas para:"],
          list: [
            "Processar compras",
            "Realizar entregas",
            "Identificar clientes",
            "Permitir acesso à conta",
            "Fornecer atendimento",
            "Enviar informações relacionadas aos pedidos",
            "Melhorar a experiência dentro da loja",
            "Prevenir atividades fraudulentas",
            "Cumprir obrigações legais",
          ],
        },
        {
          title: "4. Pagamentos",
          paragraphs: [
            "Informações sensíveis de pagamento são processadas pelos respectivos provedores de pagamento.",
            "A Flor Leve não armazena números completos de cartão ou códigos de segurança no banco de dados próprio da loja.",
          ],
        },
        {
          title: "5. Compartilhamento de informações",
          paragraphs: [
            "Algumas informações poderão ser compartilhadas somente quando necessário com serviços responsáveis por:",
          ],
          list: [
            "Pagamentos",
            "Entregas",
            "Hospedagem",
            "Autenticação",
            "Atendimento",
            "Funcionamento técnico da loja",
          ],
        },
        {
          title: "6. Cookies",
          paragraphs: [
            "O site poderá utilizar cookies e tecnologias semelhantes para funcionamento da plataforma, manutenção da sessão, preferências e análise da experiência de navegação.",
          ],
        },
        {
          title: "7. Segurança",
          paragraphs: [
            "A Flor Leve busca utilizar medidas técnicas adequadas para proteger as informações dos clientes contra acessos não autorizados, perda ou utilização indevida.",
          ],
        },
        {
          title: "8. Direitos do titular",
          paragraphs: [
            "O cliente poderá entrar em contato para solicitar informações relacionadas aos seus dados pessoais, bem como exercer direitos previstos pela legislação aplicável.",
          ],
        },
        {
          title: "9. Atualizações",
          paragraphs: [
            "Esta política poderá ser atualizada conforme mudanças na loja, nos serviços utilizados ou na legislação aplicável.",
          ],
        },
        {
          title: "10. Contato",
          paragraphs: [
            "Em caso de dúvidas relacionadas à privacidade e proteção de dados, utilize os canais oficiais de atendimento disponibilizados pela Flor Leve.",
          ],
          link: { label: "Ir para a página de Contato", to: "/contato" },
        },
      ]}
    />
  );
}
