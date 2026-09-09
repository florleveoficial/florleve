# Flor Leve — Workers / D1 / R2 (scaffold Fase 1)

> Nada aqui toca produção sozinho. Sem secrets commitados. Sem DNS alterado.

## O que já existe

- `wrangler.jsonc` — Worker `florleve-api` + bindings `PUBLIC_DB` (D1) e
  `PUBLIC_ASSETS` (R2 `florleve-public` com prefixos `products/`,
  `reviews/`, `banners/`, `categories/`, `videos/`, `uploads/`).
- `src/index.ts` — leitura pública implementada e testada localmente:
  `GET /api/health`, `/api/products`, `/api/products/:slug` (+variantes),
  `/api/categories`, `/api/reviews/:productId`, `/api/banners`, `/api/settings`
  (paginação, cache 120–300s, rate limit 300/min, CORS allowlist).
  Escrita Admin e uploads: etapas futuras.
- Rate limit é por isolate (best-effort); para produção, criar
  Cloudflare Rate Limiting Rules / WAF gerenciado no dashboard.
- `src/lib/` — CORS por allowlist, resposta JSON, `requireAdmin()` via JWT
  Supabase server-side, rate limit best-effort.
- `d1/schema.sql` — tabelas públicas com índices (aplicar com CLI autenticado).
- `.env.example` — nomes das variáveis (sem valores).

## Pré-requisito: login (dono do projeto Cloudflare executa)

```bash
npx wrangler login
npx wrangler whoami   # confirma conta correta antes de criar recursos
```

## Criar recursos (somente após confirmar a conta)

```bash
# D1 (nome preferencial: florleve-public-db)
npx wrangler d1 create florleve-public-db
# -> copiar o database_id para wrangler.jsonc

# R2 (nome preferencial: florleve-public)
npx wrangler r2 bucket create florleve-public

# Aplicar schema (modo local primeiro)
npx wrangler d1 execute florleve-public-db --local --file ./d1/schema.sql
# Produção (somente quando aprovado)
npx wrangler d1 execute florleve-public-db --remote --file ./d1/schema.sql
```

## Secrets (nunca no código)

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put ADMIN_EMAIL
```

## Deploy / debug (somente quando aprovado)

```bash
npx wrangler deploy        # publica florleve-api
npx wrangler tail          # logs em tempo real (sem dados sensíveis)
```

## CDN próprio (opcional, Fase 2)

Para servir o R2 em `cdn.florleve.com.br`, o DNS (já na Cloudflare)
precisa de **1 registro** a ser criado no dashboard (não automático):

- Tipo: `CNAME` · Nome: `cdn` · Alvo: `<bucket>.r2.cloudflarestorage.com` · Proxy: ativado (laranja)
- Em seguida, conectar domínio customizado ao bucket no dashboard R2.

Nada de DNS foi alterado por este scaffold.
