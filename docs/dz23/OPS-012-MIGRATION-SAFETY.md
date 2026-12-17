# OPS-012 — Segurança de migrations e rollback

Status: `PARTIAL` — inventário e procedimento versionados; ensaio de rollback em ambiente limpo ainda pendente.

## Regra de mudança

Migrations novas devem seguir expand/contract:

1. **Expand:** adicionar tabela/coluna/índice compatível, nullable ou com default seguro; publicar código que leia a forma antiga e a nova.
2. **Backfill:** migrar dados em lotes idempotentes, com limite, checkpoint e métrica.
3. **Converge:** mudar escritores e leitores após confirmar cobertura e ausência de linhas incompatíveis.
4. **Contract:** remover dependência antiga somente em janela autorizada, depois de backup/restore smoke e rollback aprovado.

Nenhum `DROP`, `TRUNCATE`, remoção de coluna ou mudança incompatível deve ser criado sem change ID, backup verificável, plano de restauração e aprovação do proprietário. `ON DELETE CASCADE` em FK existente é regra de dados e exige revisão de impacto; não é automaticamente um rollback.

## Inventário auditado

| Classe                   | Exemplos observados                                                                                              | Tratamento                                                                    |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Aditiva/compatível       | `dz23_mail_outbox`, `dz23_mailbox_search_projection`, `forwarding_delivery_lease_token`, `billing_ledger_outbox` | candidata a expand; validar backfill, índices e código dual-read/write        |
| Alteração de coluna      | `add_email_headers`, `update_email_status`, mudanças de default/enum                                             | revisar lock, compatibilidade de leitura e reversão de valores                |
| Remoção de índice        | `20261214224500_dz23_delivery_recipient_logical_unique` usa `DROP INDEX`                                         | allowlist explícita, índice substituto confirmado e restore drill obrigatório |
| Remoção de constraint    | `20261214200000_dz23_audit_retention` usa `DROP CONSTRAINT`                                                      | reprovar como contract sem aprovação, backup e ensaio de reintrodução         |
| Cascatas/relacionamentos | várias FKs históricas com `ON DELETE CASCADE`                                                                    | revisar propagação por tenant e testar exclusão sintética                     |

Este inventário não declara que o histórico inteiro é expand/contract. Migrations históricas permanecem imutáveis; uma correção futura deve ser aditiva e versionada.

## Procedimento de rollout

### Pré-check

- confirmar branch/SHA, change ID e janela;
- obter backup cifrado e checksum;
- confirmar restore em destino descartável e RPO conhecido;
- executar `pnpm --filter web db:migrate-deploy` apenas no ambiente autorizado;
- capturar schema antes, versão do Prisma e contagem por tabela afetada.

### Execução

- aplicar primeiro em fixture com duas tenants sintéticas;
- observar lock, duração, erro e contagens;
- executar smoke de autenticação, isolamento, mailbox, outbox e auditoria;
- só promover após leitura/escrita compatíveis e backup verificável.

### Rollback

- interromper rollout antes de executar uma migration incompatível;
- para expansão: desligar feature flag, manter coluna/tabela nova e corrigir código; não apagar dados durante incidente;
- para contract já aplicado: restaurar backup em ambiente separado, validar dados e preparar migration compensatória aditiva;
- redirecionar tráfego somente após smoke e autorização;
- registrar RTO/RPO, perda de dados (esperada/observada), SHA, migration e decisão.

Rollback não significa apagar manualmente a migration aplicada nem usar `migrate reset` em produção.

## Teste de aceitação pendente

O ensaio que fecha OPS-012 deve:

1. criar uma fixture descartável com schema anterior e dados de duas tenants;
2. aplicar a migration expand e validar leitura/escrita antiga/nova;
3. simular falha antes do contract e executar rollback de feature/configuração;
4. restaurar backup em banco limpo, aplicar migration compensatória quando necessário;
5. verificar contagens, isolamento, auditoria, outbox e smoke de mailbox;
6. registrar exit codes, duração, RTO/RPO e cleanup.

## Evidência atual e lacunas

- `pnpm --filter web test:integration:prepare:local` aplicou 84 migrations em fixture descartável Postgres 16 durante o bloco SEC-006; isso prova aplicabilidade do estado atual, não rollback.
- Restore drill local: Postgres descartável na porta 55432 aplicou 84 migrations; `pg_dump | psql` copiou `usesend_test` para `usesend_restore` e a comparação registrou `source_migrations=84 restored_migrations=84`; teardown removeu o banco restaurado, containers e rede.
- `git diff --check`, typecheck e CI verificam integridade do repositório, não restauração de banco.
- Ainda falta executar o ensaio expand/contract/restore completo e obter aprovação SRE/owner para qualquer migration destrutiva.
