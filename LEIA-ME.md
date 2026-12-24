# Claquete

Landing pública e painel autenticado, preparados para deploy estático e funções serverless na Vercel. O backend usa PostgreSQL persistente; a conexão é criada sob demanda e reaproveitada por instância. O build não acessa o banco e não aplica migrations automaticamente.

## Direção visual

A interface mantém a estética escura inspirada na referência, com tipografia editorial de alto contraste, acentos verde-lima/violeta e uma prévia do estúdio. A experiência pública apresenta proposta, ferramentas, planos e dúvidas frequentes; a área logada separa painel, editor, agenda, thumbnails e assinatura. Os guards do servidor e do cliente verificam sessão e vigência do plano.

## Rodar localmente

Requer Node.js 24:

```powershell
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Se `.env` já existir, não o sobrescreva: preserve as credenciais existentes e acrescente as novas variáveis. Preencha `DATABASE_URL` com uma URL PostgreSQL acessível e `AUTH_SECRET` com pelo menos 32 caracteres aleatórios. Para gerar o segredo no PowerShell:

```powershell
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

Defina `APP_URL=http://localhost:3000`, aplique o schema e inicie o servidor local:

```powershell
npm run db:migrate
npm run dev
```

O comando `db:migrate` aplica [database/schema.sql](./database/schema.sql) no banco indicado por `DATABASE_URL`. O servidor local usa as mesmas funções de API da Vercel; ele não mantém sessões em memória nem grava dados de conta em disco local.

## Deploy na Vercel

1. Envie o projeto para um repositório Git e importe-o na Vercel, com a raiz do projeto como **Root Directory**.
2. Crie um PostgreSQL gerenciado (por exemplo, Neon ou Supabase) e copie a URL **pooled** para reduzir conexões de funções serverless.
3. Execute `npm run db:migrate` com a URL do banco de produção, ou aplique `database/schema.sql` pelo editor SQL do provedor. Isso é uma etapa manual de provisionamento; não é executada no build.
4. Configure as variáveis em **Settings → Environment Variables**. Use os ambientes Production e Preview, e Development se utilizar `vercel dev`.
5. Faça o deploy. `vercel.json` usa `npm run build`, publica `public/` e configura a função de webhook. O build valida sintaxe e arquivos sem exigir banco ou credenciais.
6. Configure na Vexa Pay o webhook `https://SEU-DOMINIO/api/vexapay/webhook`.

### Variáveis de ambiente

Cadastre na Vercel, somente no servidor:

| Variável | Production / Preview | Uso |
|---|---|---|
| `DATABASE_URL` | Obrigatória | URL pooled do PostgreSQL |
| `AUTH_SECRET` | Obrigatória | Segredo aleatório de pelo menos 32 caracteres para proteger tokens de sessão e recuperação |
| `APP_URL` | Obrigatória | URL pública do ambiente, sem barra final |
| `VEXAPAY_API_BASE_URL` | Obrigatória para cobrar | Host HTTPS oficial da API Vexa Pay |
| `VEXAPAY_CLIENT_ID` | Obrigatória para cobrar | Credencial privada do servidor |
| `VEXAPAY_CLIENT_SECRET` | Obrigatória para cobrar | Credencial privada do servidor |
| `VEXAPAY_WEBHOOK_SECRET` | Obrigatória para webhook | Segredo de validação do webhook |
| `RESEND_API_KEY` | Obrigatória para recuperação em produção | Chave do serviço de e-mail |
| `EMAIL_FROM` | Obrigatória para recuperação em produção | Remetente verificado no serviço de e-mail |

Nenhuma variável precisa de prefixo `NEXT_PUBLIC_`; não há segredo que deva ser entregue ao navegador. Use valores próprios em Production e Preview, especialmente para `DATABASE_URL`, `AUTH_SECRET` e `APP_URL`. Mantenha `.env` fora do Git.

As tabelas de autenticação e assinatura têm RLS habilitado e não possuem políticas de acesso para clientes do navegador. O acesso é feito exclusivamente pelo backend, usando `DATABASE_URL` privada e nunca expondo credenciais do banco ao frontend.

Para desenvolvimento local, copie `.env.example` para `.env` e preencha as mesmas variáveis. A recuperação local retorna o link temporário na interface; em Production o link é enviado por e-mail e não é retornado na resposta da API.

## Autenticação e acesso

- Cadastro cria senha com `scrypt`, sessão aleatória em cookie `HttpOnly` e assinatura `trial` de 7 dias.
- Hash das sessões e tokens de recuperação fica no PostgreSQL; o token de sessão em si não é armazenado no banco.
- O limite de tentativas de autenticação também fica no PostgreSQL, não em memória da função.
- A sessão é verificada no servidor. Assinaturas `trialing` e `active` vencidas são marcadas como `expired` quando a sessão é consultada; recursos pagos respondem `402` quando não há acesso.
- Recuperação de senha usa token de uso único, armazenado como hash, com validade de 20 minutos.

## Vexa Pay

O checkout envia R$ 60,00 em BRL para `POST /api/v1/charges`, incluindo identificador externo e dados do pagador. A URL HTTPS oficial da API e o contrato real da conta Vexa Pay precisam ser confirmados antes de ativar cobranças.

O webhook `/api/vexapay/webhook` é encaminhado à única função Web Standard em `api/index.mjs`, que lê os bytes originais do `Request` antes de interpretar o JSON. Valida `X-VexaPay-Signature` como HMAC-SHA256 hexadecimal antes de alterar o banco. O evento é idempotente por `event_id`. O adaptador atual reconhece `payment.approved`, `payment.succeeded`, `payment.failed`, `subscription.canceled`, `subscription.cancelled` e `subscription.expired`; aprovações precisam corresponder à tentativa local e confirmar `amount: 60` (ou `amount_cents: 6000`) e `currency: "BRL"`.

O checkout atual cria uma cobrança individual e concede 30 dias após a aprovação. Renovação automática recorrente depende do endpoint e do formato de eventos de recorrência documentados pela Vexa Pay; não é presumida pelo adaptador.

## Build e verificações

```powershell
npm run build
npm test
```

`npm run build` não executa migrations nem abre conexões. O editor e a exportação de vídeo desta interface rodam no navegador; processamento de vídeo em servidor ou tarefas longas devem ser hospedados em um worker/serviço separado, com armazenamento de objetos para arquivos.
