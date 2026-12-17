# OPS-009 — Runbooks operacionais DZ23SEND

Status: `PARTIAL` — procedimentos versionados e revisáveis; ensaio operacional completo ainda pendente.

Este documento é para operadores autorizados. Os comandos são exemplos parametrizados: preencher o ambiente aprovado antes da execução. Não executar em produção sem janela, backup verificável, ticket e autorização do proprietário. Nunca incluir tokens, senhas, conteúdo de mensagens ou PII nos anexos de evidência.

## Guardrails comuns

1. Registrar incidente, operador, tenant afetado, início/fim, SHA, ambiente e change ID.
2. Confirmar backup/restauração disponível antes de migração, restore ou alteração de DNS.
3. Preferir `status`, `readiness`, logs redigidos e métricas; não usar `rm`, `reset` ou purge sem alvo explícito e aprovação.
4. Pausar somente o escopo afetado; preservar outbox/spool para reconciliação.
5. Após a ação, executar smoke test, verificar métricas e registrar rollback ou encerramento.

## Matriz de resposta

| ID    | Cenário                    | Primeira ação                                                       | Critério de recuperação                                            |
| ----- | -------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| RB-01 | Incidente geral            | abrir incidente, congelar mudanças e coletar health/logs redigidos  | causa contida, smoke ponta a ponta e comunicação atualizada        |
| RB-02 | Reputação/bounce/complaint | reduzir envio e ativar regras de proteção por tenant                | tendência estabilizada e seed autorizado aprovado                  |
| RB-03 | Fila saturada              | medir idade/volume, pausar produtor e preservar outbox              | idade dentro do SLO medido sem duplicidade                         |
| RB-04 | Disco cheio                | proteger dados, pausar crescimento e ampliar capacidade autorizada  | espaço e spool/DB íntegros, sem descarte silencioso                |
| RB-05 | Restore                    | declarar RTO/RPO, isolar destino e restaurar cópia cifrada          | caixa e sistema autenticam, dados e auditoria conferidos           |
| RB-06 | Rotação DKIM               | publicar seletor novo antes de retirar o antigo                     | assinatura nova verificada e seletor antigo expirado após janela   |
| RB-07 | Suspensão de tenant        | aplicar kill switch tenant-scoped e preservar dados                 | novas entregas bloqueadas, auditoria e reativação controlada       |
| RB-08 | Outage                     | fail-closed em operações críticas e comunicar status                | dependência recuperada, backlog reconciliado e sem replay indevido |
| RB-09 | Migração MX                | executar PARALLEL antes de ACTIVE e manter previous MX              | tráfego observado, cutover reversível e rollback testado           |
| RB-10 | Rollback                   | interromper mudança, identificar versão anterior e restaurar estado | smoke anterior passa e auditoria liga mudança/rollback             |

## Procedimentos

### RB-01 — Incidente geral

- **Pré-condição:** incidente aberto e escopo identificado.
- **Ações:** `docker compose ps`; health/readiness dos serviços; `gh run list` para mudança recente; consultar métricas de erro, fila e latência. Redigir logs antes de anexar.
- **Contenção:** desabilitar somente o módulo/tenant afetado pelos switches documentados; não apagar spool/outbox.
- **Saída:** timeline, impacto, causa provável, mitigação, smoke test e comunicação.
- **Rollback:** reverter somente a mudança identificada pelo change ID; revalidar migration e configuração.

### RB-02 — Reputação, bounce ou complaint

- **Pré-condição:** evidência de tendência, não apenas mensagem isolada.
- **Ações:** congelar ramp do tenant, aplicar limite/pausa, separar endereço e causa, preservar eventos de bounce/complaint.
- **Não fazer:** delisting, warmup ou envio externo sem autorização e domínio/IP aprovado.
- **Saída:** série temporal, amostra sintética autorizada, limiar que disparou e caminho de apelação.

### RB-03 — Fila saturada

- **Ações:** medir idade máxima, contagem por estado e capacidade; pausar produtores; manter jobs/outbox duráveis; corrigir causa antes de liberar.
- **Verificação:** reenfileiramento idempotente, `queueId`/outbox únicos e ausência de `COMPLETED -> PENDING`.
- **Rollback:** reativar produtor gradualmente por tenant, observando erro e idade.

### RB-04 — Disco cheio

- **Ações:** parar crescimento não essencial; medir volumes, spool, DB e logs; preservar evidência; expandir volume somente com aprovação.
- **Proibição:** apagar spool, volumes ou logs de auditoria para “liberar espaço”.
- **Verificação:** escrita controlada, fsck/health do banco quando aplicável, fila e restore smoke.

### RB-05 — Restore

- **Pré-condição:** cópia cifrada, checksum, idade e RPO conhecidos; destino isolado.
- **Ações:** restaurar DB, spool, objetos, caixas e chaves conforme ordem dependente; aplicar migrations compatíveis; iniciar em modo não público.
- **Verificação:** login sintético, isolamento tenant, busca, envio/recebimento controlados, auditoria e RTO/RPO medidos.
- **Rollback:** descartar apenas o ambiente de restore identificado, nunca a origem.

### RB-06 — Rotação DKIM

- **Ações:** gerar chave no boundary aprovado; persistir cifrada; publicar TXT novo; aguardar propagação/TTL; sincronizar Rspamd; verificar assinatura; somente depois retirar seletor antigo.
- **Rollback:** manter seletor antigo durante a janela e reativá-lo se verificação falhar; não versionar chave privada.
- **Evidência:** seletor, timestamps, resultado DNS sanitizado, assinatura verificada e auditoria.

### RB-07 — Suspensão de tenant

- **Ações:** confirmar autoridade e motivo; ativar switches tenant-scoped; preservar mailbox, outbox e auditoria; comunicar o tenant.
- **Verificação:** novas operações recusadas, mensagens existentes preservadas, nenhum cross-tenant e reativação exige aprovação.
- **Rollback:** reativação explícita, smoke do tenant e registro da decisão.

### RB-08 — Outage de dependência

- **Ações:** classificar dependência (DB, Valkey, MTA, Stalwart, DNS); aplicar fail-closed nas decisões de segurança; preservar trabalho durável; iniciar comunicação.
- **Verificação:** recuperação sem replay, reconciliação de outbox/spool, readiness e smoke.
- **Rollback:** remover somente override temporário com change ID.

### RB-09 — Migração MX

- **Pré-condição:** domínio/autorização, TTL reduzido, ingestão paralela e destino de rollback confirmados.
- **Ações:** criar plano `PLANNED`; iniciar `PARALLEL`; observar tráfego; só então `ACTIVE`; preservar `previousMx`.
- **Rollback:** voltar para `previousMx`, manter ingestão paralela até estabilização e medir perda/duplicidade.
- **Proibição:** declarar cutover por alterar apenas fixture local; DNS público exige aprovação externa.

### RB-10 — Rollback de mudança

- **Ações:** interromper rollout; registrar SHA anterior/novo, migration e configuração; executar procedimento reversível; confirmar backup.
- **Verificação:** CI do SHA alvo, smoke funcional, autorização, auditoria e métricas antes/depois.
- **Encerramento:** atualizar change control, incidente, riscos residuais e plano de prevenção.

## Registro de ensaio

Para cada RB, anexar: `runbook_id`, data, ambiente, operador, change ID, pré-condições, comandos (sem segredos), início/fim, exit codes, logs redigidos, métricas, resultado, lacunas e rollback. Um runbook sem ensaio permanece `NOT_TESTED`/`PARTIAL`; este documento sozinho não comprova RTO, RPO, SLO, produção ou DR.

## Lacunas atuais

- Não há ainda ensaio completo dos dez runbooks em ambiente descartável com métricas e logs anexados.
- OCI, DNS/PTR, reputação, status page, break-glass e restore offsite exigem ambiente/decisão externa.
- RTO/RPO e SLO devem ser medidos, não estimados.
