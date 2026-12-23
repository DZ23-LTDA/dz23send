# Manifesto de evidências sanitizadas

`EVIDENCE-MANIFEST.json` é um array de registros por requisito e ambiente,
conforme o contrato TST-006. Cada registro contém requisito, gate, comando,
commit, ambiente, timestamps, status, reviewer, autorização externa,
limitações e artefatos `EVID-*` com SHA-256. O manifesto não contém corpo de
e-mail, segredo, token, credencial, IP de produção ou captura bruta.

O contrato estrutural está em `EVIDENCE-MANIFEST.schema.json`. O verificador
aplica o contrato fechado (inclusive `additionalProperties: false`), exige o
conjunto completo de artefatos selecionados, rejeita registros e IDs de
evidência duplicados e recalcula cada SHA-256. Uma revisão independente exige
`reviewer.is_author=false`, `reviewer.review_artifact_id` e uma evidência do
mesmo registro com `type="independent-review"`; `PASS` exige essa mesma
condição. Isso comprova a vinculação estrutural do artefato, mas não autentica
a identidade humana do revisor. A geração local usa `PARTIAL` e
`review_artifact_id=null` quando não existe revisão independente comprovada.

Gerar após atualizar os artefatos:

```text
node scripts/evidence-manifest.mjs generate
```

Verificar integridade:

```text
pnpm evidence:manifest verify
```

O verificador exige o conjunto fechado de arquivos definido pelo script e
falha se qualquer arquivo for alterado, removido ou adicionado fora da lista.
Isso comprova a integridade dos artefatos selecionados e a estrutura mínima do
registro TST-006; não transforma evidência sintética em homologação de produção
nem substitui revisor independente.
