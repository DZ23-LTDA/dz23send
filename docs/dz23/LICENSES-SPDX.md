# Licenças e fonte correspondente — DZ23SEND V5/V6

Status: inventário em reconciliação; confirmação por SHA, revisão jurídica e decisão do dono ainda pendentes. Não usar este arquivo como autorização de lançamento.

| Componente   | Versão/SHA no lab                                                                             | Hipótese SPDX                                        | Confirmação                                                                   | Estado     |
| ------------ | --------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------- | ---------- |
| useSend base | tag `v1.11.0` / SHA local `6d8882699ba8c9ff1f7d5b903f546ab386c9d7a6`                          | AGPL-3.0                                             | revisar licença e derivação                                                   | NOT_TESTED |
| Postfix      | Debian Bookworm package                                                                       | confirmar upstream/package                           | SBOM + notice                                                                 | NOT_TESTED |
| Rspamd       | `3.11`, image `sha256:116c2e05bb03073f5ff3b41f407fb5f9ac13ae726e8f8d0cd56231e97d49d7b7`       | Apache-2.0                                           | SBOM + notice do image/SHA ainda pendentes                                    | PARTIAL    |
| Stalwart     | `v1.2.4`, image `sha256:df7bab393cf4cf35c66358cec777d8329049b523ec0a3846f79741f9136b4518`     | Community AGPL-3.0; Enterprise License também existe | página oficial confirma Community/AGPL; ainda faltam decisão C10, notices e corresponding source do artefato exato | PARTIAL    |
| Valkey       | `8.1-alpine`, image `sha256:bed06242130285d540e3ab29a3a4128b72a05aeef0753d89320d5c1bd9a3998f` | BSD-3-Clause                                         | notice/SBOM completo e revisão jurídica pendentes                             | PARTIAL    |
| Postal       | candidata T-C                                                                                 | MIT (confirmar no SHA)                               | spike comparativo                                                             | NOT_TESTED |

## Dependência AGPL removida do webmail

`ua-parser-js@2.0.10` apareceu no inventário local como `AGPL-3.0-or-later` e era usado somente para exibir navegador/SO em eventos de abertura/clique. O commit de auditoria substitui essa dependência por um parser local mínimo de exibição, remove o pacote e seus tipos de `apps/web/package.json` e do lockfile. A busca posterior não encontra mais `ua-parser-js` no lockfile nem no código do webmail.

Antes de F4: decidir reuso/separação/substituição; a página `/legal/source`
agora identifica tag/commit e aponta para scripts/notices do checkout público.
Ainda falta publicar/verificar o artefato correspondente e concluir a revisão
jurídica quando a licença exigir oferta de Corresponding Source.

EVIDENCE: `docker image inspect rspamd/rspamd:3.11 stalwartlabs/stalwart:v1.2.4 valkey/valkey:8.1-alpine --format ...` em 2026-12-13 -> digests locais confirmados e registrados também em `runtime-components.spdx.json`; labels OCI de licença do Stalwart estavam vazios, portanto o SPDX foi confirmado por documentação oficial, não inferido do label.

EVIDENCE: `docs/dz23/runtime-components.spdx.json` -> SBOM SPDX-2.3 mínimo dos três componentes de imagem observados; `licenseConcluded=NOASSERTION` mantém revisão jurídica/notices/corresponding source como pendência. Não é aprovação comercial nem inventário completo de dependências.

EVIDENCE: `pnpm licenses list --json` em 2026-12-12 -> 18 buckets e 1.120 entradas de dependências; a máquina executou pnpm 11.25.0, enquanto `package.json` fixa pnpm 11.11.0, e `corepack` não está disponível. Inventário preliminar apenas; não substitui SBOM CycloneDX, verificação por lockfile no toolchain pinado, notices ou revisão de licença.

EVIDENCE: `pnpm why ua-parser-js --recursive` antes da alteração -> dependência direta de `web@0.1.0`; `pnpm install --lockfile-only` após a alteração + `rg -n "ua-parser-js|AGPL-3.0-or-later" pnpm-lock.yaml apps/web package.json` -> pacote removido do lockfile e do webmail. A remoção reduz uma obrigação AGPL transitiva, mas não substitui a auditoria SPDX completa nem a decisão do dono sobre AGPL do produto/base e Stalwart.

Referências: [Rspamd license](https://docs.rspamd.com/), [Stalwart Community](https://www.stalwart.email/open-source/), [Valkey license](https://github.com/valkey-io/valkey/blob/unstable/LICENSE).
