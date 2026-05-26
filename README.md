# RoboLeads API

Backend para automacao de WhatsApp e captacao/atendimento de leads, usando uma API Node.js com integracao Baileys.

## O que este projeto mostra

- Servidor Express para expor endpoints de integracao.
- Uso de Baileys para conexao WhatsApp.
- Suporte a QR Code de autenticacao.
- Persistencia via PostgreSQL.
- Logging com Pino.

## Stack

- Node.js
- Express
- Baileys
- PostgreSQL
- Pino
- QRCode

## Como rodar

```bash
npm install
npm start
```

Ajuste as variaveis de ambiente antes de executar em producao.

## Observacao

Projeto voltado a automacao e relacionamento via WhatsApp. Evite commitar tokens, sessoes ou credenciais sensiveis.
