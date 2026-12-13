# DEC-2026-12-13-004 — Secret boundary do DKIM

- Status: proposed
- Context: `DkimKey.privateKeyCiphertext` precisa ser descriptografado somente no boundary que materializa o signer Rspamd; a chave mestra não pode vir do banco, logs, Git ou configuração pública.
- Options:
  - Docker Secrets — simples para o compose/host único; depende de operação correta do swarm/host e escrow/rotação externos.
  - SOPS + age — bom para GitOps e backup cifrado; exige disciplina de chave age, unlock no deploy e proteção do host.
  - OCI Vault — centraliza rotação/auditoria na Oracle; adiciona dependência externa e precisa de tenancy, IAM e disponibilidade comprovados.
- Recommendation: não promover uma opção sem decisão do owner e sem gate L3; manter o runtime com `masterKey` injetado e nenhum valor operacional versionado.
- Impact: secret management, deploy, recovery/escrow, auditoria, rotação de DKIM e autorização de produção.
- Owner: owner do DZ23
- Evidence: `PLANO-MESTRE-DZ23SEND-V7.md:291`; `docs/dz23/ADR-003-dkim-authority-rspamd-provisional.md:16-27`; `apps/web/src/server/mail/rspamd-dkim-reloader.ts`.
- Date: 2026-12-13
