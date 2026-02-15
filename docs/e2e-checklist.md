# E2E Checklist (Foco em Brechas)

## Preparacao
1. Subir dependencias:
```bash
docker compose up -d postgres redis
```
2. Aplicar schema:
```bash
npm run prisma:generate
npx prisma migrate deploy
```
3. Subir API:
```bash
npm run start:dev
```

## Auth e Sessao
1. Registrar usuario novo em `POST /auth/register`.
2. Fazer login em `POST /auth/login`.
3. Validar acesso em rota protegida (`GET /users/me`).
4. Rodar refresh em `POST /auth/refresh` e validar token antigo invalido.
5. Rodar logout e validar refresh token revogado.
6. Testar `POST /auth/forgot-password` com email inexistente e existente:
- Com `PASSWORD_RESET_RETURN_TOKEN=false`: resposta deve ser indistinguivel.
- Com `PASSWORD_RESET_RETURN_TOKEN=true`: campo `resetToken` pode existir em ambos.

## Wallet (Integridade de Saldo)
1. Depositar via `POST /wallet/deposit`.
2. Tentar saque sem identidade verificada: deve falhar (422).
3. Verificar identidade e repetir saque: deve funcionar.
4. Tentar saque acima do saldo: deve falhar (400).
5. Validar extrato em `GET /wallet/transactions`.

## Betting (Condicao de Corrida)
1. Criar evento admin e odds.
2. Fazer 2 requests simultaneas de aposta com stake que excede saldo total:
- Exatamente uma deve passar; outra deve falhar por saldo insuficiente.
3. Fechar evento e validar liquidacao:
- Status da aposta atualizado (`WON`/`LOST`/`VOID`).
- `lockedBalance` reduzido corretamente.
- Transacao `BET_SETTLEMENT` criada.

## Admin e RBAC
1. Token de usuario comum em `/admin/*` deve retornar 403.
2. Token admin deve criar evento, alterar odd e fechar evento.
3. Atualizar odd de evento fechado deve falhar.

## Cache e Coerencia
1. Consultar `GET /events` duas vezes e confirmar cache hit (latencia menor).
2. Atualizar odd via admin.
3. Consultar `GET /events` novamente e validar dado novo (cache invalidado).

## Nao Funcional
1. Forcar payload invalido (campos extras) e validar `forbidNonWhitelisted`.
2. Disparar varias requests no mesmo minuto e validar throttling.
3. Validar formato de erro padronizado pelo filtro global.
