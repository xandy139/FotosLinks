# Drive Links (JSON + Vercel)

Sistema leve para cadastrar links de pastas compartilhadas do Google Drive e gerar links personalizados (ex: `seudominio.com.br/fotos-evento`), salvando tudo em um único arquivo **JSON** — localmente em `data/links.json` e na **Vercel** usando **Vercel Blob**.

## Como funciona

- **Localmente:** salva direto em `data/links.json` (sem precisar criar conta nem banco).
- **Na Vercel:** detecta automaticamente a variável `BLOB_READ_WRITE_TOKEN` e salva o mesmo `links.json` no **Vercel Blob** (gratuito, configurado em 1 clique no painel da Vercel).
- **Painel `/admin`:** protegido por login/senha com cookie assinado (`HttpOnly`).
- **Redirecionamento `/:slug`:** redireciona com HTTP `302` (`no-store`) direto para a pasta do Google Drive.

---

## Como publicar na Vercel (3 passos)

1. **Suba esta pasta para um repositório no GitHub** (privado ou público) e importe o repositório na [Vercel](https://vercel.com).
2. **Conecte o Vercel Blob (onde o `links.json` fica salvo):**
   - No painel do projeto na Vercel, abra a aba **Storage** -> **Create Database** -> **Blob**.
   - Crie a store (pode ser **Private**, recomendado) e conecte ao projeto. A Vercel adiciona `BLOB_READ_WRITE_TOKEN` automaticamente.
3. **Configure as variáveis de ambiente** em **Settings -> Environment Variables**:
   - `ADMIN_USER` = seu usuário (ex: `admin`)
   - `ADMIN_PASSWORD` = uma senha forte
   - `SESSION_SECRET` = qualquer texto longo e aleatório (ex: 40+ caracteres)
   - `GOOGLE_DRIVE_API_KEY` = chave da Google Drive API v3 (para listar e exibir as fotos)
   - *(Opcional — Curadoria de Fotos)* `GOOGLE_OAUTH_CLIENT_ID` = ID do cliente OAuth 2.0 (Aplicativo da Web) no Google Cloud para o botão **"Conectar Google Drive"** criar a pasta `<Evento> - Ocultas` e mover fotos
   - *(Opcional — Curadoria com IA)* `GEMINI_API_KEY` = chave do Google AI Studio para ativar a curadoria com **Gemini Vision** (foco, olhos fechados, expressão e melhores fotos de sequências repetidas)
   - *(Opcional)* `BASE_URL` = seu domínio próprio (ex: `https://links.seudominio.com.br`) — se deixar vazio, usa automaticamente o domínio atual.
4. Faça um **Redeploy** e acesse `https://seu-projeto.vercel.app/admin`.

---

## Como testar localmente

Execute `iniciar.bat` (usa Node.js ou Deno automaticamente) ou rode:

```powershell
# Com Node.js 20+
npm start

# Ou com Deno
deno run --allow-net --allow-read --allow-write --allow-env src/server.js
```

Depois abra `http://localhost:3000/admin` (login padrão no `.env`: `admin` / `admin123`).
Os links criados localmente ficam salvos em `data/links.json`.
