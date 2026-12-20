# ADR-001 — Topologia de correio F0

Status: decisão provisória para laboratório; não é autorização de produção.
Data: 2026-12-14

## Contexto e critérios

O produto precisa oferecer envio próprio, recebimento, caixa webmail e MCP sem usar relay/caixa SaaS como autoridade. A comparação deve considerar portas e autenticação, **Autoridade de política/estado**, evento por destinatário, ARM64, licença, operação em 12 GiB e recuperação.

## Candidatas

### T-A: Postfix de borda + Rspamd + política DZ23 + Stalwart store

- Postfix termina MX/submission e mantém o transporte SMTP; 25 aceita MX e não anuncia AUTH, enquanto 587/465 exigem TLS antes de AUTH.
- Rspamd é o candidato para SPF/DKIM/DMARC/ARC/spam na borda; a integração operacional completa ainda precisa ser ensaiada.
- A política DZ23/ Postgres é a autoridade de RCPT, remetente, quota, supressão, outbox e eventos; Valkey permanece acelerador.
- Stalwart é o candidato para JMAP/IMAP/Sieve e armazenamento de caixa, com credencial administrativa somente server-side.
- Evidência existente: fixtures `docker/mail-own`, testes SMTP, outbox/MTA, reconciliação por destinatário e probe Stalwart v1.2.4 em `linux/amd64`.

### T-B: Stalwart all-in-one

- Stalwart terminaria MX/submission, armazenaria caixas e exporia JMAP/IMAP; a política DZ23 continuaria externa para tenancy, quota e autorização.
- Vantagem: menos processos e integração potencialmente menor para uma caixa básica.
- Risco residual: a cadeia local Postfix→LMTP foi provada em fixture efêmero, mas edição/licença, recursos exigidos, eventos externos por destinatário e operação de produção não foram formalmente aceitos.
- Resultado da comparação: não escolhido neste F0 por falta de evidência operacional suficiente, não por alegação de incompatibilidade definitiva.

### T-C: Postal + Stalwart store

- Postal seria o MTA de saída/entrada e Stalwart continuaria como store; a política DZ23 e o Postgres permaneceriam autoridades do produto.
- Vantagem potencial: eventos e operação de entrega nativos do Postal.
- Risco: a versão/SHA, eventos nativos por destinatário, MariaDB, ARM64, telemetria, licença e custo de operação não foram executados na fixture deste repositório.
- Resultado da comparação: não escolhido neste F0 porque não há benchmark nem prova de runtime local; permanece candidata futura mediante decisão do dono.

## Decisão

Adotar **T-A como topologia de referência do laboratório**: Postfix de borda, Rspamd na borda, política DZ23/Postgres como autoridade de negócio e Stalwart como store mediado server-side. A decisão é provisória e deliberadamente não declara produção, ARM64, licença, LMTP, Oracle, reputação ou egress público como aprovados.

| Dimensão                | T-A                                                                                           | T-B                                             | T-C                                    |
| ----------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| Portas/auth             | Postfix 25 + 587/465; testes locais existentes                                                | Stalwart all-in-one; cadeia pública não provada | depende do runtime Postal não ensaiado |
| Política/estado         | DZ23/Postgres, outbox e reconciliador observáveis                                             | DZ23 externo + store integrado                  | DZ23 externo + Postal/Store            |
| Evento por destinatário | Postfix queue-ID + `DeliveryRecipient` provados em fixture; SMTP→LMTP→JMAP provado localmente | eventos externos e operação ainda não provados  | eventos nativos não provados           |
| Caixa                   | Stalwart JMAP/IMAP/Sieve em fixture                                                           | Stalwart JMAP/IMAP/Sieve em fixture             | Stalwart JMAP/IMAP/Sieve em fixture    |
| ARM64                   | não verificado                                                                                | não verificado                                  | não verificado                         |
| Licença/SHA             | Rspamd/Stalwart ainda em reconciliação                                                        | Stalwart ainda em reconciliação                 | Postal/SHA ainda não auditados         |
| 12 GiB                  | amostras locais, não carga piloto completa                                                    | não medido como topologia completa              | não medido                             |
| Decisão F0              | referência provisória                                                                         | rejeitada por falta de evidência                | rejeitada por falta de evidência       |

## Invariantes e limites

1. Um canal não pode contornar autorização, quota, supressão ou tenancy da política DZ23.
2. Postgres é a fonte de verdade de negócio; Valkey não é fonte de recuperação.
3. O MTA é transporte; `queue-ID` deve ser reconciliado com ID DZ23, tentativa e destinatário.
4. A escolha não autoriza relay externo, deploy, compra de capacidade ou abertura de portas públicas.
5. A matriz C03/F0-S3 permanece `PARTIAL` até prova ARM64, licença/edição, egress/Oracle, carga, spool externo e operação de produção; a cadeia LMTP local já foi verificada.

## Evidência e próxima prova

- `docs/dz23/STALWART-SPIKE.md`: fixture Stalwart v1.2.4 em amd64, provisionamento, JMAP, IMAP TLS, Sieve, quota, isolamento, FTS e restore local.
- `apps/smtp-server/src/submission.integration.test.ts`: AUTH após TLS em submissão e ausência de AUTH no listener MX.
- `apps/web/src/server/mail/mail-outbox-mta-recovery.integration.test.ts`: outbox, perda de Valkey, término de worker, MTA fixture e reconciliação queue-ID.
- Próximas provas: runtime ARM64, verificação SPDX/SHA e decisão do dono, carga completa, spool/egress externo e ensaio OCI/egress.
