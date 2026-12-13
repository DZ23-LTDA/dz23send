# Núcleo local de SRS

Estado: `PARTIAL` — existe um núcleo local determinístico para envelope sender, mas a integração com o fluxo de forwarding, Postfix, ARC, DKIM e retorno SMTP ainda não foi aceita.

## Contrato implementado

- `mintSrsAddress` normaliza o sender, liga a assinatura ao `tenantId`, timestamp, segredo, domínio de forwarding e sender original.
- O envelope usa o formato local `SRS0=<tenantId>=<timestamp>=<secretId>=<signature>=<base64url(sender)>@<forwardingDomain>`; o sender é codificado para não criar ambiguidade no parsing.
- A assinatura é HMAC-SHA-256 truncada para 18 bytes e a comparação usa `timingSafeEqual`.
- O emissor escolhe o segredo ativo mais recente; o verificador aceita qualquer segredo ainda ativo, permitindo rotação sobreposta.
- O verificador rejeita tenant diferente, domínio diferente, assinatura adulterada, segredo desconhecido, timestamp futuro além da tolerância e endereço expirado. A idade padrão é sete dias e a tolerância de futuro é cinco minutos.
- O `InboundWorker` captura o `MAIL FROM` no boundary SMTP e, somente para um destino configurado com `forwardingDomain` e segredos em runtime, entrega ao callback um `MAIL FROM` SRS tenant-bound.

## Limites explícitos

Este é um núcleo local de envelope e não uma prova de interoperabilidade completa com SRS0/SRS1 de terceiros. A integração demonstrada ocorre no worker local; ainda não há mutação do `MAIL FROM` no Postfix, retorno real por SRS, ARC sealing/verification, preservação DKIM após reescrita, DSN/backscatter ou teste de cutover MX. O segredo só deve entrar por configuração segura em runtime; os testes usam valores fictícios.

`EVIDENCE: apps/inbound/src/srs.ts + apps/inbound/src/srs.unit.test.ts -> tsc exit 0 e Vitest 2 arquivos / 10 testes aprovados; mint/verify, adulteração, isolamento por tenant, rotação, expiração e validação de entrada cobertos.`
