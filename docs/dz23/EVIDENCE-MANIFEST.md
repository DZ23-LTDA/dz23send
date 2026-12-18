# Manifesto de evidências sanitizadas

`EVIDENCE-MANIFEST.json` contém SHA-256 e tamanho dos artefatos documentais selecionados para rastreabilidade local, incluindo o roteiro TST-007. O manifesto não contém corpo de e-mail, segredo, token, credencial, IP de produção ou captura bruta.

O contrato estrutural está em `EVIDENCE-MANIFEST.schema.json`. O verificador também rejeita campos extras, conjunto de arquivos divergente, tamanho divergente e hash SHA-256 divergente.

Gerar após atualizar os artefatos:

```text
node scripts/evidence-manifest.mjs generate
```

Verificar integridade:

```text
pnpm evidence:manifest verify
```

O verificador exige o conjunto fechado de arquivos definido pelo script e falha se qualquer arquivo for alterado, removido ou adicionado fora da lista. Isso comprova integridade dos artefatos selecionados; não transforma evidência sintética em homologação de produção.
