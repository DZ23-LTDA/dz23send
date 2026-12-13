# Matriz de portas — DZ23SEND V5/V6

| Porta | Exposição prevista | Serviço | Política | Estado |
|---:|---|---|---|---|
| 25 | pública, MX controlado | Postfix | SMTP direto; sem AUTH; egress somente para MX | NOT_TESTED |
| 465/587 | pública | Postfix/submission | TLS obrigatório; AUTH local; rate limit | PARCIAL |
| 993 | pública | Stalwart/IMAP TLS | caixa autenticada; limite de sessão | NOT_TESTED |
| 443 | pública | painel/API/backend | sessão, API keys e JMAP mediado | PARCIAL |
| 80 | condicional | ACME/redirect | abrir somente durante procedimento autorizado | NOT_TESTED |
| 24/4190 | privada | LMTP/ManageSieve | rede interna; sem bind público | NOT_TESTED |
| JMAP/admin store | privada | Stalwart | somente backend de provisioning | NOT_TESTED |
| Postgres/Valkey | privada | dados/cache | nenhuma porta pública | PARCIAL |

EVIDENCE: `docker/mail-own/compose.yml` → portas de laboratório 25/587, 8080, 993 e 465 estão mapeadas para teste local; não são exposição Oracle.
