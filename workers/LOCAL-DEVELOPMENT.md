# Testar a loja com Cloudflare local

Execute na raiz do projeto, em dois terminais:

```powershell
npm.cmd run dev:worker
```

```powershell
npm.cmd run dev --workspace=apps/store -- --port 8080 --strictPort
```

- Loja: http://localhost:8080
- API: http://127.0.0.1:8787/api/health
- Produtos: http://127.0.0.1:8787/api/products

O Wrangler executa o Worker e emula D1/R2 localmente. Usa os dados que
já existem em `workers/.wrangler/state`; não consulta o D1 de produção.
Essa pasta é ignorada pelo Git. Uma instalação nova não terá esses dados.
Para reinstalar as dependências do Worker: `npm.cmd --prefix workers ci`.

## Configuração

O perfil `.env.development.local` da raiz ativa os repositories de produtos,
categorias e avaliações. O modelo está em `.env.development.example`.
O `.env` existente continua fornecendo a configuração Supabase.
O perfil local não é carregado pelo build de produção padrão.

Com R2 desligado, imagens e metadados complementares de avaliações continuam
vindo do Supabase. O PDP carrega a galeria completa; listagens usam uma imagem
por produto. Home, sacola, sugestões de busca do cabeçalho e pseudo-categorias
continuam usando suas consultas Supabase existentes.

Isso é um teste híbrido da integração, não uma migração integral da loja.
Não habilitar R2 até validar a entrega pública das imagens.
Auth, pedidos, pagamentos e Admin permanecem com sua implementação atual.

O Worker de produção permite somente as origens da loja no CORS. Não é
necessário alterar o CORS de produção ou fazer deploy para este teste local.

## Conferir e desligar

No terminal da Store, `[data-source] ... source=cloudflare` identifica o
repository que usou a API. `source=supabase-fallback` indica fallback.
Na aba Rede do navegador, as chamadas de API devem apontar para a porta 8787.

Para voltar ao Supabase, altere as três flags `VITE_USE_CLOUDFLARE_*` para
`false` no perfil local e reinicie a Store. Para parar os servidores, use
Ctrl+C em cada terminal.
