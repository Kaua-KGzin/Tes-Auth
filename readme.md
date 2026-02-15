# Bet Platform Backend

Backend de plataforma de apostas esportivas com arquitetura limpa, foco em escalabilidade, seguranca e organizacao.

## Stack Tecnologica
- Backend: Node.js + NestJS
- Banco: PostgreSQL
- Cache/infra de baixa latencia: Redis
- ORM: Prisma
- Auth: JWT (access + refresh)
- Seguranca: bcrypt (via `bcryptjs`), DTO validation, rate limiting, guards por papel
- Logs: `nestjs-pino` (estruturados)
- Deploy: Docker + Docker Compose

## Principais Funcionalidades
- Autenticacao e Usuario
- Registro com senha criptografada (algoritmo bcrypt)
- Login, refresh e logout com JWT
- Recuperacao e reset de senha (fluxo simulado com token seguro)
- Verificacao de identidade simulada (`PENDING`, `VERIFIED`, `REJECTED`)
- Carteira
- Deposito e saque simulados
- Historico de transacoes
- Bloqueio/desbloqueio de saldo para apostas
- Apostas
- Listagem de eventos e odds ativas
- Criacao de aposta com bloqueio atomico de saldo
- Calculo de payout potencial
- Liquidacao automatica no encerramento do evento
- Admin
- Criar eventos
- Atualizar odds dinamicas por versao
- Encerrar evento e liquidar apostas
- Metricas basicas

## Estrutura de Pastas
```text
.
|- prisma/
|  |- schema.prisma
|  |- seed.ts
|- src/
|  |- common/
|  |  |- auth/
|  |  |- decorators/
|  |  |- filters/
|  |  |- guards/
|  |  |- utils/
|  |- config/
|  |- infra/
|  |  |- prisma/
|  |- modules/
|  |  |- admin/
|  |  |- auth/
|  |  |- betting/
|  |  |- health/
|  |  |- users/
|  |  |- wallet/
|  |- app.module.ts
|  |- main.ts
|- docker-compose.yml
|- Dockerfile
|- package.json
```

## Modelagem de Banco (ERD)
```mermaid
erDiagram
  User ||--o| Wallet : has
  User ||--o{ Bet : places
  User ||--o{ PasswordResetToken : owns
  User ||--o{ RefreshSession : owns
  User ||--o| IdentityVerification : has
  User ||--o{ SportEvent : manages

  Wallet ||--o{ WalletTransaction : registers
  Wallet ||--o{ Bet : funds

  SportEvent ||--o{ EventOdd : has
  SportEvent ||--o{ Bet : receives
  EventOdd ||--o{ Bet : snapshots
```

Entidades principais:
- `User`: conta, perfil, role, status de identidade.
- `Wallet`: saldo disponivel e saldo bloqueado.
- `WalletTransaction`: ledger da carteira (deposito, saque, lock, unlock, settlement).
- `SportEvent`: evento esportivo e status.
- `EventOdd`: odd dinamica por selecao/versionamento.
- `Bet`: aposta com snapshot da odd, stake e payout.
- `PasswordResetToken` e `RefreshSession`: seguranca de sessao e recuperacao.
- `IdentityVerification`: historico de verificacao simulada.

## Endpoints REST (Exemplos)

### Auth
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`

### Usuario
- `GET /users/me`
- `POST /users/identity/verify`

### Carteira
- `GET /wallet`
- `POST /wallet/deposit`
- `POST /wallet/withdraw`
- `GET /wallet/transactions?page=1&limit=20`

### Apostas
- `GET /events`
- `GET /events/:eventId`
- `POST /bets`
- `GET /bets/me?page=1&limit=20`

### Admin (JWT + role ADMIN)
- `POST /admin/events`
- `PATCH /admin/events/:eventId/odds`
- `POST /admin/events/:eventId/close`
- `GET /admin/metrics`

## Fluxo Completo de Uma Aposta
1. Usuario autentica com `POST /auth/login`.
2. Usuario deposita saldo em `POST /wallet/deposit`.
3. Usuario consulta `GET /events` e escolhe uma odd.
4. Usuario envia `POST /bets` com `oddId` e `stake`.
5. Sistema valida evento/odd, e em uma transacao unica:
   - move saldo de `availableBalance` para `lockedBalance`;
   - grava transacao `BET_LOCK`;
   - cria a `Bet` com snapshot da odd e payout potencial.
6. Admin encerra evento com `POST /admin/events/:eventId/close`.
7. Sistema liquida apostas pendentes:
   - `WON`: desbloqueia stake e credita payout;
   - `LOST`: remove stake bloqueada e nao credita payout;
   - `VOID`: devolve stake.
8. Sistema grava `BET_SETTLEMENT` e atualiza status final da aposta.

## Seguranca Implementada
- Rate limiting global com `@nestjs/throttler`.
- Hash de senha com `bcrypt`.
- JWT access/refresh com sessao persistida e revogavel.
- Validacao de usuario ativo a cada request autenticada (JWT strategy consulta banco).
- Recovery de senha sem enumeracao de usuario quando `PASSWORD_RESET_RETURN_TOKEN=false`.
- DTO validation com `ValidationPipe` global (`whitelist` e `forbidNonWhitelisted`).
- Guards de autenticacao e autorizacao por papel.
- Tratamento global de excecoes com padronizacao de resposta.
- Prisma ORM (queries parametrizadas) reduzindo risco de SQL injection.
- Logs estruturados com `pino` (com redaction de dados sensiveis).

## Como Rodar
1. Copie variaveis:
```bash
cp .env.example .env  # Linux/Mac
Copy-Item .env.example .env  # PowerShell
```
2. Suba banco e redis:
```bash
docker compose up -d postgres redis
```
3. Instale dependencias:
```bash
npm install
```
4. Gere client Prisma e aplique migracao:
```bash
npm run prisma:generate
npx prisma migrate dev --name init
```
Arquivos de migracao SQL versionados em `prisma/migrations/`.
5. (Opcional) seed admin:
```bash
npm run prisma:seed
```
6. Execute API:
```bash
npm run start:dev
```

Healthcheck:
- `GET /health`

## Boas Praticas para Producao
- Usar secrets seguros para JWT e rotacao periodica.
- Habilitar TLS/HTTPS no edge.
- Configurar Redis dedicado para cache/rate-limit distribuido.
- Executar migracoes no deploy (`prisma migrate deploy`).
- Adicionar testes e2e para fluxos de saldo/aposta/liquidacao.
- Monitorar metricas de erro/latencia e eventos suspeitos (fraude/abuso).

Checklist sugerido de validacao e2e: `docs/e2e-checklist.md`.
