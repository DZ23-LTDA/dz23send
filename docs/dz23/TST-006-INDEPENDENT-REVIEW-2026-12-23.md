---
tipo: revisao-independente
revisor: Codex
data: 2026-12-23
projeto: DZ23SEND
tags: [TST-006, evidencia, manifesto, revisao-independente]
---

# Revisão independente do mecanismo de evidência — TST-006

## Escopo

Revisão independente, somente leitura, dos quatro artefatos solicitados:

- `docs/dz23/EVIDENCE-MANIFEST.schema.json`
- `scripts/evidence-manifest.mjs`
- `docs/dz23/EVIDENCE-MANIFEST.json`
- `scripts/evidence-manifest.test.mjs`

O escopo cobre o contrato estrutural, a geração/verificação do manifesto, a
integridade SHA-256 dos artefatos selecionados e a cobertura dos testes nativos.
Não houve alteração em scripts, schema ou manifesto, nem commit/push.

## Comandos executados e resultados

| Comando                                     | Resultado                                               | Exit code |
| ------------------------------------------- | ------------------------------------------------------- | --------: |
| `node scripts/evidence-manifest.mjs verify` | `verified 1 manifest records and 54 evidence artifacts` |         0 |
| `node scripts/evidence-manifest.test.mjs`   | 5 testes aprovados, 0 falhas                            |         0 |
| `node --version`                            | `v26.13.1`                                              |         0 |
| `pnpm --version`                            | `11.25.0`                                               |         0 |
| `git rev-parse HEAD`                        | `72bc3eba3254ffea8fa39f8a1c056a7469eb860b`              |         0 |
| `git status --short --branch`               | branch `dz23/main`, working tree limpo na inspeção      |         0 |

## Caminhos e SHA observados

SHA-256 calculado no workspace auditado:

| Caminho                                   | SHA-256                                                            |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `docs/dz23/EVIDENCE-MANIFEST.schema.json` | `4d934a804597e9f8ceb013716c1ac2fce758d873ecec7453e54a22ce61093051` |
| `scripts/evidence-manifest.mjs`           | `544d77762cb0706b0cdc6048ccb2fb5a57fc1c2c51cfd2c39e62ebfb05c63410` |
| `docs/dz23/EVIDENCE-MANIFEST.json`        | `f114c59d4430f4cd99a759d240455417383032a9bc8c7fb3063cb4b50851fd84` |
| `scripts/evidence-manifest.test.mjs`      | `6d561fde04dea1f343910edd3762bec22c71f3e0a109f9a8a55b4de45835f47b` |

O manifesto contém um registro `TST-006`, gate `F1`, status `PARTIAL` e 54
artefatos. O commit registrado no manifesto é
`655d867c8d07035bd064e5edb485a5472533d0b4`, diferente do `HEAD` observado
`72bc3eba3254ffea8fa39f8a1c056a7469eb860b`.

## Achados

### TST006-IR-001 — Verificação não vincula `env.commit` ao `HEAD` atual

Severidade: média.

`currentCommit()` é usado durante `generate`, mas `verify()` não compara
`record.env.commit` com o commit atual do repositório. O comando de verificação
recalcula os SHA-256 dos 54 caminhos e valida a estrutura, porém pode retornar
exit 0 quando os artefatos ainda correspondem a um manifesto gerado em outro
commit. Isso ocorre nesta execução: o manifesto registra
`655d867c8d07035bd064e5edb485a5472533d0b4`, enquanto o workspace auditado está
em `72bc3eba3254ffea8fa39f8a1c056a7469eb860b`.

Impacto: o resultado `verify` comprova a integridade atual dos arquivos
selecionados, mas não comprova que o registro de ambiente/commit pertence ao
`HEAD` auditado. Há risco de atribuição de evidência ao commit errado.

Recomendação: fazer `verify` rejeitar, por padrão, registros cujo
`env.commit` não seja o `HEAD` atual, ou declarar explicitamente um modo
histórico separado e testado. Adicionar teste de regressão para commit
divergente.

### TST006-IR-002 — Suíte nativa não cobre as invariantes de execução de `verify`

Severidade: baixa a média.

Os cinco testes cobrem forma do registro, vínculo de revisão independente,
duplicação de IDs/registros e ambiente malformado. Eles não exercitam a função
de verificação do manifesto contra um arquivo alterado, arquivo ausente,
conjunto incompleto/extra de caminhos ou commit divergente. O comando real
passou nesta execução, mas a cobertura atual pode deixar regressões nessas
invariantes sem detecção pela suíte.

Recomendação: adicionar testes negativos de integração que executem ou
exercitem a mesma lógica de `verify` para hash divergente, caminho ausente,
conjunto divergente e `env.commit` obsoleto, sem enfraquecer as validações.

### TST006-IR-003 — Estado `PARTIAL` e ausência de revisor independente no manifesto

Classificação: bloqueador de promoção, não defeito do mecanismo.

O manifesto auditado declara `status: PARTIAL`, `reviewer.is_author: true` e
`review_artifact_id: null`. O schema e o verificador corretamente impedem que
um registro `PASS` seja aceito sem revisor independente e artefato vinculado.
Esta revisão foi produzida como arquivo independente, mas, por instrução da
tarefa, o manifesto não foi alterado para vinculá-la.

## Limitações

- A revisão não valida semanticamente o conteúdo de cada um dos 54 artefatos;
  valida a estrutura e os hashes conforme o mecanismo local.
- Não foi executado CI remoto, homologação de produção, revisão de identidade
  humana do revisor ou teste de persistência fora do workspace.
- A memória compartilhada indicada pelo padrão DZ23 não estava disponível em
  `D:\IA-Workspace\Memoria-Compartilhada` neste ambiente.
- O runtime local reportou `pnpm 11.25.0`, enquanto o manifesto registra
  `pnpm@11.11.0`; essa diferença reforça que o manifesto não representa o
  ambiente atual sem regeneração, embora não seja usada como critério pelo
  verificador.

## Recomendação objetiva

**TST-006 não pode ser `PASS` nesta revisão. Deve permanecer `PARTIAL`.**

O comando real de verificação passou com exit 0 e demonstra integridade dos 54
artefatos selecionados, mas há divergência entre o commit registrado e o
`HEAD`, a suíte não cobre a invariância de commit/hash em cenários negativos e
o manifesto ainda não contém revisão independente vinculada. Para considerar
`PASS`, é necessário regenerar/reconciliar o manifesto no commit auditado,
ampliar a verificação de vínculo de commit e registrar uma revisão independente
vinculada, seguida de nova execução com exit 0.
