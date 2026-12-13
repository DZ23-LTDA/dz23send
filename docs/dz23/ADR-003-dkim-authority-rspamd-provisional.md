# ADR-003 — Autoridade DKIM própria (provisória)

Status: `PROVISIONAL — owner sign-off pending`

## Contexto

O plano V7 prioriza a topologia T-A: Postfix na borda, Rspamd como autoridade única de SPF/DKIM/DMARC/ARC/spam e Stalwart como armazenamento de caixas. O fluxo herdado ainda usa SES para gerar a chave e verificar a identidade do domínio.

## Decisão provisória

Usar o Rspamd operado pela DZ23 como candidato à autoridade de assinatura DKIM. Não integrar o caminho de produção enquanto os contratos abaixo não forem comprovados.

## Contrato necessário

1. `Domain`/`DkimKey` deve ter seletor rotacionável, versão, estado, data de criação/expiração e vínculo tenant-scoped.
2. A chave privada deve ser cifrada em repouso por uma chave mestra fora do banco; a chave mestra deve usar SOPS+age, Docker secrets ou OCI Vault após Q08/SEC-003.
3. Somente o assinador Rspamd deve ler a chave privada; web, API e logs recebem apenas a chave pública e metadados.
4. O provisionamento precisa ser saga: gerar → persistir cifrado → sincronizar mapa Rspamd → publicar DNS → verificar TXT → ativar; falha deve permitir rollback sem deixar chave órfã.
5. Rotação deve publicar o novo seletor antes de retirar o antigo, aceitar ambos durante a janela definida e manter restore/escrow offline.
6. Os registros próprios devem substituir `amazonses.com`: MX/return-path, SPF, DKIM, DMARC e TLS-RPT precisam ser calculados pelo componente DZ23 e testados em DNS fixture.

## Não decidido

- componente definitivo de secret store;
- formato e transporte do mapa Rspamd;
- retenção/rotação e escrow;
- autorização do dono para o componente escolhido e para a topologia T-A final.

## Critério de aceitação da implementação futura

Fixture descartável cria um domínio sintético, gera a chave, expõe somente a pública no DNS fixture, sincroniza o assinador, assina uma mensagem pelo Postfix, verifica o cabeçalho DKIM, rotaciona a chave, restaura o estado e prova isolamento entre dois tenants. Nenhum teste deve chamar AWS/SES.

EVIDENCE: `rg -n "T-A|Rspamd|DkimKey|amazonses|ses.addDomain|ses.getDomainIdentity" PLANO-MESTRE-DZ23SEND-V7.md MATRIZ-DZ23SEND-V7.csv apps/web/src/server/service/domain-service.ts apps/web/src/server/aws/ses.ts docker/mail-own` -> T-A/Rspamd é prioridade do plano, `DkimKey` é requisito da matriz e o caminho atual SES foi localizado; nenhum aceite de produção foi inferido.

## Limite

Esta ADR não autoriza DNS, Oracle, produção, segredo real, migração destrutiva ou promoção de C02/SEND-003/SEC-003. Requer owner sign-off antes da integração operacional.
