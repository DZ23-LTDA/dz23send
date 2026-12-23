# F0-S8 — orçamento local da fixture

Estado: `PARTIAL`.

O probe [probe-resource-budget.ps1](../../docker/mail-own/probe-resource-budget.ps1) sobe somente a fixture `docker/mail-own`, coleta amostras de uso de memória dos cinco serviços próprios (`inbound`, `postfix`, `rspamd`, `mail-cache` e `stalwart`) e mede os volumes de dados/configuração/log. O teto de planejamento usado é 12 GiB.

## Evidência

`EVIDENCE: .\docker\mail-own\probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -> samples=3 max_total_rss=0.319GiB budget=12GiB within_budget=True; per_service=mail-cache=0.004GiB,postfix=0.01GiB,rspamd=0.29GiB,stalwart=0.015GiB; volumes=stalwart-data=4096B,stalwart-config=4096B,rspamd-data=50337769B,postfix-logs=5123B.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> samples=3 max_total_rss=0.296GiB budget=12GiB within_budget=True; per_service=mail-cache=0.004GiB,postfix=0.004GiB,rspamd=0.277GiB,stalwart=0.011GiB; volumes=stalwart-data=4096B,stalwart-config=4096B,rspamd-data=50053748B,postfix-logs=4773B; exit 0.`

`EVIDENCE: pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> samples=3 max_total_rss=0.3GiB budget=12GiB within_budget=True; per_service=mail-cache=0.004GiB,postfix=0.006GiB,rspamd=0.279GiB,stalwart=0.011GiB; volumes=mail-own_stalwart-data=4096B,mail-own_stalwart-config=4096B,mail-own_rspamd-data=50053748B,mail-own_postfix-logs=4579B; exit 0.`

`EVIDENCE: 2026-12-17, probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -SmtpPort 11049 -SubmissionPort 11611 -> samples=3 max_total_rss=0.311GiB budget=12GiB within_budget=True; per_service=mail-cache=0.004GiB,postfix=0.004GiB,rspamd=0.282GiB,stalwart=0.022GiB; volumes observados; exit 0 e teardown concluído.`

`EVIDENCE: 2026-12-20, pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -SmtpPort 11049 -SubmissionPort 11611 -> samples=3 max_total_rss=0.320GiB budget=12GiB within_budget=True; per_service=inbound=0.021GiB,mail-cache=0.004GiB,postfix=0.004GiB,rspamd=0.279GiB,stalwart=0.013GiB; one_shot=rspamd-arc-init_exit=0,rspamd-arc-key_exit=0; sete volumes medidos; exit 0 e teardown concluído.`

## Atualização 2026-12-20 — limites cgroup da fixture

O compose da fixture agora declara `mem_limit` finito para cada serviço
persistente e one-shot observado pelo probe: `inbound=512MiB`,
`postfix=512MiB`, `rspamd=1GiB`, `mail-cache=256MiB`, `stalwart=2GiB` e
`rspamd-arc-init`/`rspamd-arc-key=256MiB` cada. O probe consulta
`HostConfig.Memory` depois da criação dos containers e, para cada serviço
persistente, lê o limite efetivo em `/sys/fs/cgroup/memory.max` (cgroup v2) ou
`/sys/fs/cgroup/memory/memory.limit_in_bytes` (cgroup v1). O probe falha se o
limite estiver ausente, ilimitado ou diferente da configuração declarada, e
verifica a soma configurada contra o teto de 12 GiB. Os one-shots são validados
por `HostConfig.Memory` porque podem terminar antes da leitura do cgroup.

`EVIDENCE: docker compose -f docker/mail-own/compose.yml config --quiet -> exit 0; probe local com 3 amostras -> max_total_rss=0.317GiB, budget=12GiB, within_budget=True, configured_limit=4.75GiB, within_configured_budget=True, limites finitos em todos os sete serviços, ambos one-shots exit=0, volumes medidos e teardown concluído.`

Esta fatia fecha somente o contrato local de limites cgroup da fixture. C08,
F0-S8 e OPS-002 permanecem `PARTIAL`: ainda faltam Postgres/web/workers/
observabilidade no orçamento completo, carga piloto e picos, swap/zram/OOM,
alertas de disco 70/85/95%, inventário Oracle, capacidade, restore e custo.

O resultado é uma medição de fixture amd64 em repouso, não um SLO ou capacidade de produção. Faltam inventário da VM/tenancy Oracle, carga piloto, picos sob mensagens, política de swap/zram, alertas de disco 70/85/95%, custo e modelo de caixas × quota × índice × spool × backup.

## Atualização 2026-12-18 — cobertura ampliada e build limpo

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -SmtpPort 11049 -SubmissionPort 11611 -BudgetGiB 12 -> samples=3 max_total_rss=0.317GiB budget=12GiB within_budget=True; per_service=inbound=0.021GiB,mail-cache=0.003GiB,postfix=0.004GiB,rspamd=0.276GiB,stalwart=0.011GiB; one_shot=rspamd-arc-init_exit=0,rspamd-arc-key_exit=0; volumes=inbound-spool=4096B,rspamd-data=50057844B,rspamd-arc=5775B,stalwart-data=4096B,stalwart-config=4096B,postfix-logs=5254B,postfix-spool=90145B; exit 0.`

Esta execução usou `--build` para evitar reutilização de imagem local obsoleta e cobriu os serviços, one-shots e volumes da fixture declarados no probe. Continua sendo uma medição local amd64 em repouso; não comprova capacidade, custo ou alertas da VM Oracle.

`EVIDENCE: GitHub Actions run 50221283049, Verify mail resource budget -> samples=2 max_total_rss=0.331GiB budget=12GiB within_budget=True; per_service=inbound=0.021GiB,mail-cache=0.008GiB,postfix=0.004GiB,rspamd=0.286GiB,stalwart=0.011GiB; one_shot=rspamd-arc-init_exit=0,rspamd-arc-key_exit=0; sete volumes medidos; exit 0.`

Esta é a primeira execução automatizada do probe no runner CI. Ela confirma a fixture reproduzível no ambiente do workflow, mas não substitui a medição de shape, carga e alertas da VM Oracle.

## Atualização 2026-12-23 — limites cgroup no Compose de produção

O Compose de produção agora declara `mem_limit` para os serviços que ele
controla, com valores padrão e overrides explícitos por ambiente:

| Serviço     | Limite padrão |
| ----------- | ------------: |
| Postgres    |         2 GiB |
| Valkey      |       512 MiB |
| RustFS      |         1 GiB |
| RustFS init |       256 MiB |
| UseSend web |         2 GiB |
| MCP         |         1 GiB |

Os valores podem ser ajustados por `POSTGRES_MEMORY_LIMIT`,
`REDIS_MEMORY_LIMIT`, `RUSTFS_MEMORY_LIMIT`, `RUSTFS_INIT_MEMORY_LIMIT`,
`USESEND_MEMORY_LIMIT` e `MCP_MEMORY_LIMIT`. O contrato não presume que a
soma desses limites seja a capacidade da VM: ainda é necessário medir RSS/pico
e disco no ambiente alvo.

`EVIDENCE: docker/prod/compose.yml -> seis serviços do control plane possuem
mem_limit finito e configurável; docker compose config --quiet deve ser
executado com as variáveis obrigatórias do ambiente para validar a expansão.`

Limite: o Compose de produção não contém Postfix, Rspamd ou Stalwart; esses
serviços seguem sendo a fronteira de mail própria separada. Portanto esta
alteração fortalece o controle cgroup do control plane, mas C08/OPS-002
continua `PARTIAL` até o orçamento integrado incluir os serviços de mail,
workers, observabilidade, swap/OOM, alertas de disco, carga e inventário da
VM Oracle.
