# Fourux: desenvolvimento e deploy

Um só projeto Next.js. O `server.mjs` arranca um só servidor:

- `/api`, `/uploads`, `/health` e `/api-docs` → a API (Express, em `api/`);
- tudo o resto → as páginas (React, em `web/src`, entregues pelo Next.js).

## No computador

```bash
npm install
cp .env.example .env            # e preencha JWT_SECRET
npm run prisma:generate         # cliente do Prisma para SQLite
npm run prisma:migrate          # cria api/prisma/prisma/dev.db
npm run dev                     # http://localhost:3000 (páginas e API)
npm test                        # testes da API
```

## DigitalOcean (App Platform)

1. **Base de dados.** Em *Databases*, crie um PostgreSQL gerido, na mesma região da app.
2. **App.** Em *Apps → Create App*, escolha o GitHub, este repositório e o ramo `main`. Configure:
   - Tipo: *Web Service* (Node.js)
   - Build command: `npm run build`
   - Run command: `npm start` (aplica as migrações e arranca em modo de produção)
   - HTTP port: `8080`. A DigitalOcean passa-a na variável `PORT`, e o servidor usa-a.
   - Health check: HTTP, caminho `/health`
   - Tamanho: 1 GB de memória ou mais (Next.js, API e tratamento de imagens)

   A app `lidera` (Nova Iorque, base `lidera-db`) foi criada a 21/11/2026 a partir do endereço público do repositório, sem ligar o GitHub. Por isso não há deploy automático: depois de um push, faça-o no painel (*Actions → Force Rebuild and Deploy*).
3. **Variáveis de ambiente da app:**
   - `DATABASE_URL`: ligue a base de dados à app, e a variável fica `${nome-da-base.DATABASE_URL}&connection_limit=10`. A base de 1 GB aceita poucas ligações, e durante um deploy há duas instâncias da app ligadas ao mesmo tempo.
   - `JWT_SECRET`: 48 ou mais caracteres aleatórios, cifrada. Se for o mesmo valor da Render, ninguém perde a sessão na mudança.
   - `ADMIN_EMAIL` e `ADMIN_PASSWORD`: opcionais, cifradas. Criam o primeiro administrador.
   - `TRUST_PROXY`: `2`, o número de proxies à frente da app. Foi testado a 21/11/2026: com 1, a API lia o IP de um proxy, e todos partilhavam os limites de pedidos e de login; com 3, um `X-Forwarded-For` falso enganava o limite. Na Render eram 3.

   O `npm start` já fixa `NODE_ENV=production`. `CORS_ORIGIN`, `PUBLIC_URL` e `VITE_API_URL` deixam de ser precisos.
4. **Dados atuais (Render → DigitalOcean), antes de 29/11/2026:**
   - copie a base `lidera-db` da Render com `pg_dump`, ativando o acesso externo só durante a cópia;
   - restaure-a na base nova;
   - depois corra uma vez, na consola da app, `node api/scripts/uploads-relativos.js`. As fotos já enviadas deixam de apontar para a `lidera-api` antiga e passam a `/uploads/…`. Pode correr mais do que uma vez.
5. **Troca.** Teste o endereço da DigitalOcean: login, feed (fotos antigas incluídas), Bíblia, mensagens, painel e doações. Depois aponte o domínio para lá e desligue os serviços da Render.

## Voz humana na Bíblia

O botão **Ouvir** usa só a voz humana do Google (Chirp 3 HD); a voz do telemóvel não é usada. Sem a chave, o Ouvir avisa que a voz não está disponível. Para ligar a voz (já ligada em produção desde 11/12/2026, chave no projeto Google "APLICATIVO ORIGINAL UMADW"):

1. No [Google Cloud](https://console.cloud.google.com), crie um projeto, ative a **Cloud Text-to-Speech API** e ative a faturação (o Google exige-a mesmo para o uso grátis).
2. Em *APIs e serviços → Credenciais*, crie uma **chave de API** e restrinja-a só à Text-to-Speech API.
3. Na DigitalOcean, em *Settings → App-Level Environment Variables*, junte `GOOGLE_TTS_API_KEY` (cifrada) e faça *Force Rebuild and Deploy*.

Como funciona e quanto custa:

- Cada capítulo é gravado na primeira vez que alguém o ouve e fica guardado na base (`bible_audio`) para todos. Os seguintes ouvem do arquivo, sem custo.
- O servidor conta as letras enviadas por mês (`bible_tts_usage`) e para em `BIBLE_TTS_MONTHLY_CHARS` (padrão 900 000, abaixo do milhão grátis do Google). Passado o limite, só os capítulos já gravados tocam até ao mês seguinte; os outros mostram um aviso.
- Os áudios ocupam no máximo `BIBLE_AUDIO_CACHE_MB` (padrão 150 MB) da base; acima disso apagam-se os ouvidos há mais tempo.
- Cada pessoa pede no máximo 60 capítulos por hora.
- Num mesmo aparelho só uma aba lê de cada vez: ao tocar Ouvir numa aba, as outras param.
- Para testar outra voz, mude `BIBLE_TTS_VOICE` (os áudios já gravados com a voz antiga deixam de ser usados e são apagados aos poucos).

### Português e inglês, e as gravações de pessoas

A aba Bíblia tem a sua própria escolha de língua (fica no aparelho); a plataforma continua na língua da pessoa.

- As gravações livres estão em `api/src/modules/bible/recordings.service.js`, uma por língua. Hoje só o inglês: Bob Souer, Berean Standard Bible, CC0 1.0 (bereanbible.com/audio), 1189 MP3, 5,1 GB. Uma língua sem gravação usa a voz do Google.
- Da primeira vez, o capítulo toca do site de origem (openbible.com) e o servidor guarda uma cópia no Spaces, em `biblia/en-souer/`. Depois toca da cópia. Sem `SPACES_KEY`, toca sempre da origem.
- Se a gravação não abrir em 15 segundos, a leitura segue com a voz do Google.

Grifos e anotações (`bible_marks`) são de cada pessoa: a API só devolve os da própria conta.
