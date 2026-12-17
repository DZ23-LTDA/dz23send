# Oferta técnica de código-fonte

Estado: `IMPLEMENTED / NOT_HOMOLOGATED`.

## Mecanismo

- A página pública `/legal/source` identifica o repositório público
  `https://github.com/DZ23-LTDA/dz23send`.
- O build injeta `NEXT_PUBLIC_GIT_SHA`; a página transforma esse valor em um
  link para o commit exato servido.
- O mesmo commit contém `package.json`, `pnpm-lock.yaml`, Dockerfile,
  migrações, scripts de build e a documentação de notices/licenças.
- O build é controlado em CI/host autorizado; a imagem de runtime não baixa
  pacotes. A publicação no GHCR e a validação do digest ainda são pendentes.

## Limites

Este mecanismo técnico não é aprovação jurídica, não escolhe entre reuso,
separação ou substituição de componentes AGPL e não promete que todos os
notices estão completos. A decisão Q08 do proprietário, a revisão jurídica e a
verificação do artefato publicado continuam obrigatórias antes de F4.

## Verificação

```text
GET /legal/source -> página pública sem sessão
NEXT_PUBLIC_GIT_SHA=<sha> -> link /commit/<sha> e /blob/<sha>/docs/dz23/LICENSES-SPDX.md
```
