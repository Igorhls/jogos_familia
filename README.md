# 🎉 Noite de Jogos em Família

Aplicativo web interativo estilo programa de auditório / Jackbox para festas em família (Natal, aniversários, reuniões), com tela principal para TV/Projetor e interação em tempo real pelo celular.

Funciona tanto **100% na nuvem com Vercel + Supabase** (plano gratuito, funciona no Wi-Fi e no 4G) quanto **offline no Wi-Fi local**!

## Jogos Inclusos

1. **🎯 Jogo das 3 Pistas (Estilo Silvio Santos — Por Turnos)**
   - **Modo Presencial (Falando):** a TV mostra de qual pessoa ou grupo é a vez, com botões rápidos de **Acertou (+10 / +6 / +3 pts)** e **Errou → Próxima Pista**.
   - **Modo Online (Celulares por Turno):** QR Code + código da sala; o campo de resposta no celular libera somente quando chegar a vez de cada participante digitar.
   - 36 desafios prontos + editor para adicionar, editar ou excluir pistas.

2. **⚖️ Tribunal da Justiça da Família ("Quem é o mais...?")**
   - Sala criada no projetor com **QR Code + Código de 4 letras**.
   - Familiares entram pelo navegador do celular (sem baixar nada), digitam o nome e escolhem um emoji.
   - Votação em tempo real com contador na TV (sem revelar votos antes da hora).
   - Revelação dramática do vencedor + gráfico de barras + **quem votou em quem** aberto na tela.
   - 40 perguntas prontas (Família + Natal) + editor para perguntas personalizadas.

---

## ☁️ Como publicar grátis na Vercel + Supabase (Recomendado)

### Passo 1 — Criar o projeto no Supabase (grátis)
1. Acesse [supabase.com](https://supabase.com) e clique em **New Project**.
2. No menu lateral esquerdo do projeto, abra **SQL Editor** → **New query**.
3. Copie todo o conteúdo do arquivo [`supabase/schema.sql`](supabase/schema.sql), cole lá e clique em **Run**.
4. Vá em **Project Settings → API** (ou **Connect → App Frameworks**) e copie:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon / public key**

*(Na primeira vez que o site abrir, ele preenche automaticamente as 36 pistas e as 40 perguntas no seu banco! E o tempo real usa Supabase Realtime Broadcast, que já vem ativo por padrão.)*

### Passo 2 — Subir na Vercel (grátis)
1. Suba esta pasta para um repositório no seu **GitHub**.
2. Acesse [vercel.com](https://vercel.com) → **Add New Project** → importe o repositório.
3. A Vercel detecta Vite automaticamente (`Build Command: npm run build`, `Output Directory: dist`, e o arquivo `vercel.json` já cuida das rotas `/jogar/...`).
4. Em **Environment Variables**, adicione as 2 chaves do Supabase:
   - `VITE_SUPABASE_URL` = sua Project URL
   - `VITE_SUPABASE_ANON_KEY` = sua chave anon/public
5. Clique em **Deploy** — pronto! O link público da Vercel já abre com HTTPS e o QR Code funciona para qualquer celular (Wi-Fi ou 4G).

---

## 📶 Como rodar localmente no Wi-Fi de casa (sem Supabase)

Se não configurar `VITE_SUPABASE_URL`, o app usa automaticamente o servidor local Express + Socket.IO:
- **Windows:** dê um duplo clique em `INICIAR_JOGO.bat`.
- **Terminal:** `npm install && npm run build && npm start` → abra `http://localhost:3000`.
