# Núcleo local de SRS

Estado: `PARTIAL` — existe um núcleo local determinístico para envelope sender e o fixture de borda agora prova SRS + ARC + preservação MIME; retorno SMTP real, MX público e interoperabilidade externa ainda não foram aceitos.

## Contrato implementado

- `mintSrsAddress` normaliza o sender, liga a assinatura ao `tenantId`, timestamp, segredo, domínio de forwarding e sender original.
- O envelope usa o formato local `SRS0=<tenantId>=<timestamp>=<secretId>=<signature>=<base64url(sender)>@<forwardingDomain>`; o sender é codificado para não criar ambiguidade no parsing.
- A assinatura é HMAC-SHA-256 truncada para 18 bytes e a comparação usa `timingSafeEqual`.
- O emissor escolhe o segredo ativo mais recente; o verificador aceita qualquer segredo ainda ativo, permitindo rotação sobreposta.
- O verificador rejeita tenant diferente, domínio diferente, assinatura adulterada, segredo desconhecido, timestamp futuro além da tolerância e endereço expirado. A idade padrão é sete dias e a tolerância de futuro é cinco minutos.
- O `InboundWorker` captura o `MAIL FROM` no boundary SMTP e, somente para um destino configurado com `forwardingDomain` e segredos em runtime, entrega ao callback um `MAIL FROM` SRS tenant-bound.
- Novos endereços também carregam um correlator opaco derivado do `InboundMessage.id`, codificado em base64url e coberto pela mesma assinatura HMAC. `verifySrsAddress` o retorna apenas após validação completa; endereços antigos sem correlator seguem compatíveis.
- `bounce-correlation.ts` valida o envelope nulo e os metadados mínimos de DSN, prioriza `Original-Recipient`/`Final-Recipient` e só devolve o tenant, sender original e correlator após a verificação SRS. O `InboundWorker` separa o correlator opaco e o endpoint interno persiste a transição idempotente em `ForwardingDelivery` com escopo de tenant e destino.

## Limites explícitos

Este é um núcleo local de envelope e não uma prova de interoperabilidade completa com SRS0/SRS1 de terceiros. A integração demonstrada captura o `MAIL FROM` no worker, reescreve-o para SRS, passa pela cadeia Postfix→Rspamd e sela ARC com chave RSA gerada em volume efêmero; o sink confirmou `ARC-Seal`, `ARC-Message-Signature` e `ARC-Authentication-Results`, sem alterar DKIM/Reply-To/From/corpo. Ainda não há retorno real por SRS, DSN/backscatter seguro, MX público, verificação ARC por DNS externo ou teste de cutover MX. O segredo só deve entrar por configuração segura em runtime; os testes usam valores fictícios e a chave ARC da fixture nunca é versionada.

`EVIDENCE: apps/inbound/src/srs.ts + apps/inbound/src/srs.unit.test.ts -> tsc exit 0 e Vitest 2 arquivos / 10 testes aprovados; mint/verify, adulteração, isolamento por tenant, rotação, expiração e validação de entrada cobertos.`

`EVIDENCE: 2026-12-19, apps/inbound/src/srs.ts + apps/inbound/src/index.ts + apps/inbound/src/srs.unit.test.ts -> pacote inbound 5 arquivos / 47 testes, build TypeScript e diff check aprovados; correlator opaco foi assinado, recuperado após verificação e rejeitado quando adulterado. C12 continua PARTIAL porque o consumidor de DSN/bounce e a prova MTA/MX ainda não estão fechados.`

`EVIDENCE: 2026-12-19, apps/inbound/src/bounce-correlation.ts + apps/inbound/src/bounce-correlation.unit.test.ts -> pacote inbound 6 arquivos / 49 testes aprovados; DSN nulo, Auto-Submitted, Reporting-MTA, Original/Final-Recipient e SRS correlacionável foram validados, com rejeição de legado não correlacionável e remetente forjado. Persistência em ForwardingDelivery ainda pendente.`

`EVIDENCE: 2026-12-19, apps/inbound/src/index.ts + apps/inbound/src/server.ts + apps/web/src/app/api/internal/inbound/bounce/route.ts + apps/web/src/server/service/forwarding-delivery.ts -> consumidor persistente implementado; inbound 51/51, web direcionado 9/9, typecheck/build/lint/diff-check locais com exit 0. A persistência exige o correlator exatamente igual a messageId:destinationId e replay retorna ALREADY_BOUNCED. Interoperabilidade MTA/MX público, produção e homologação independente continuam não verificadas.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes aprovados; o worker reescreveu somente o MAIL FROM para SRS e preservou byte-a-byte o raw MIME contendo DKIM-Signature, Reply-To, From e corpo. A prova é local e não substitui Postfix/ARC público.`

`EVIDENCE: 2026-12-16, probe-dual-route-e2e.ps1 -NoBuild -> exit 0/status PASS; init Node gerou chave RSA PKCS#1 somente no volume efêmero do Rspamd, o sink encontrou ARC-Seal, ARC-Message-Signature e ARC-Authentication-Results, SRS tenant-bound e preservação de DKIM/Reply-To/From/corpo. FWD-003 segue PARTIAL por faltar retorno SMTP SRS, DSN/backscatter e MX público.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: probe-dual-route-e2e.ps1 com imagens reconstruídas não chegou ao runtime porque o Dockerfile falhou em pnpm turbo prune web durante a resolução de 1.518 entradas no registry npm; logs registraram múltiplas requisições ao registry com 10–57s e retries. Uma execução anterior com -NoBuild chegou ao sink, mas usou imagem anterior à integração e foi descartada como evidência de SRS.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-15, probe-dual-route-e2e.ps1 com segredos efêmeros e rebuild solicitado -> o processo permaneceu vivo por mais de cinco minutos em docker compose up --build --wait, exibindo somente as etapas de build de mail-web/inbound/postfix; nenhum serviço novo do projeto iniciou e não houve erro de aplicação observável. A execução foi interrompida, os containers/volumes efêmeros dz23-stalwart-probe-* foram removidos explicitamente e os serviços dual-route preexistentes foram preservados. Não é evidência de PASS; repetir quando o BuildKit/registry estiver responsivo.`
