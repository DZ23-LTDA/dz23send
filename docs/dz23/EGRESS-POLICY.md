# Política de egress — DZ23SEND V7

Default: deny. O compose local não constitui prova de aplicação de firewall.

## Permitido por função

- DNS aprovado e NTP no host;
- ACME/CA/OCSP/CRL pelo agente de certificados;
- mirrors/registries aprovados somente durante build ou control plane;
- SMTP TCP 25 do MTA para MX remoto autorizado;
- backup para destino privado aprovado;
- HTTPS de webhook por worker dedicado, com bloqueio de redes privadas, metadata e redirecionamento inseguro.

## Proibido

- Resend, ImprovMX ou qualquer relay/caixa SaaS no runtime;
- OAuth externo obrigatório, billing gateway, busca/antispam/observabilidade SaaS;
- SMTP genérico a partir do web worker;
- metadata de cloud a partir de containers;
- tokens ou chaves de SaaS no código, logs, fixtures ou relatórios.

## Prova pendente

F0-S6 precisa aplicar nftables/policy de rede Docker em fixture descartável, testar tráfego permitido e bloqueado, coletar log/pcap sanitizado e inventariar SDKs transitivos. O probe Docker abaixo cobre a política de rede `internal` em fixture local; nftables/pcap, OCI e inventário completo de SDKs continuam pendentes. Estado: `PARTIAL`.

## Reexecução atual — 2026-12-19

`powershell -NoProfile -ExecutionPolicy Bypass -File
docker/mail-own/probe-egress-policy.ps1` terminou com exit 0 e retornou
`mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`,
`web_to_external_blocked=True`, `mta_network_internal=True`,
`mta_egress_internal=False`, `web_network_internal=True`. A verificação
posterior não encontrou containers ou redes com o prefixo
`dz23-egress-probe`. `node scripts/verify-egress-dependencies.mjs` retornou
`violations=0` e `pnpm topology:verify` retornou `violations=0`.

Esta execução comprova a política de segmentação Docker da fixture e a
ausência de referências de runtime proibidas no escopo verificado. Ela não
substitui nftables/pcap, OCI ou inventário completo de SDKs; F0-S6 permanece
`PARTIAL`.

EVIDENCE: `rg -n "RESEND|IMPROVMX" apps/web package.json turbo.json packages` → nenhum uso ativo encontrado no caminho web revisado; isso não substitui prova de egress.

EVIDENCE: `docker/mail-own/probe-egress-policy.ps1` -> `mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`, `web_to_external_blocked=True`, `mta_network_internal=True`, `web_network_internal=True`; redes e container removidos no `finally`. Ensaio Docker local, sem inferir nftables/OCI/pcap.

EVIDENCE: `powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-egress-policy.ps1` -> exit 0; após corrigir a limpeza idempotente, o probe reproduziu os cinco invariantes acima e não deixou as redes/containers da fixture.

## Reexecução atual — 2026-12-22

`powershell -NoProfile -ExecutionPolicy Bypass -File
docker/mail-own/probe-egress-policy.ps1` terminou com exit code `0` e retornou
`mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`,
`web_to_external_blocked=True`, `mta_network_internal=True`,
`mta_egress_internal=False`, `web_network_internal=True`. As mensagens
`nc: bad address 'mx'` e `wget: can't connect to remote host (1.1.1.1):
Network unreachable` foram recusas esperadas dos caminhos bloqueados. O
`finally` removeu os containers e redes da fixture.

Esta reexecução fortalece a evidência de segmentação Docker local, mas não
substitui nftables, captura pcap, OCI, TCP25 público, PTR/rDNS ou reputação.
F0-S6 continua `PARTIAL`.

EVIDENCE: `docker compose -p mail-own -f docker/mail-own/compose.yml up -d --wait; ... ps; ... down -v --remove-orphans` -> os cinco serviços mail-own ficaram saudáveis; `mail` foi criado como rede `internal: true`, `mta-egress` como rede roteada exclusiva do Postfix; teardown removeu containers, redes e volumes da fixture. A separação local não prova nftables/OCI.

EVIDENCE: `powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-egress-policy.ps1` em 2026-12-13 -> `mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`, `web_to_external_blocked=True`, `mta_network_internal=True`, `mta_egress_internal=False`, `web_network_internal=True`; as mensagens `nc: bad address 'mx'` e `wget: Network unreachable` foram recusas esperadas dos caminhos bloqueados; exit 0 após teardown.

EVIDENCE: `rg -n -i "smtp\.usesend\.com|app\.usesend\.com|docs\.usesend\.com" docker/prod --glob '!**/*.test.ts'` -> nenhum fallback de relay upstream no compose de produção após a correção; a aplicação ainda contém referências legadas de compatibilidade/branding que permanecem inventariadas e impedem declarar autonomia total.

EVIDENCE: `docker compose -f docker/prod/compose.yml config --quiet` com variáveis descartáveis de fixture -> compose exige `FROM_EMAIL` e `SMTP_HOST`, fixa `DZ23_MAIL_TRANSPORT=smtp` e não permite selecionar SES no serviço de produção; o MTA/egress externo ainda precisa de homologação OCI/nftables.

EVIDENCE: `node scripts/verify-egress-dependencies.mjs` -> `runtimeRoots=[apps/web,apps/inbound,apps/smtp-server,apps/mcp-server]`, pacotes/referências de runtime Resend/ImprovMX proibidos: `violations=0`. O gate foi adicionado ao `package.json` como `egress:verify` e ao workflow `Web Tests`; ele cobre dependências e referências de relay, mas não substitui nftables/OCI/pcap.

EVIDENCE: `pnpm topology:verify` -> `usesendNetworks=[default,mail]`, `postfixNetworks=[mail,mta-egress]`, `mailInternal=true`, `mtaEgressConsumers=[postfix]`, `violations=0`, exit 0. O contrato `scripts/verify-mail-topology-contract.mjs` materializa a composição de produção com `docker compose config --format json` e falha se web/usesend, inbound, Rspamd ou Stalwart receberem `mta-egress`, se `mail` deixar de ser interna ou se a imagem do usesend perder o digest. Isso fortalece a prova local de segmentação; ainda não substitui nftables/OCI/pcap ou uma execução na VM Oracle.

## Hardening do compose de produção — 2026-12-23

O serviço `usesend` de produção não recebe mais credenciais, endpoints ou
flags AWS/SES/SNS legados. O único transporte configurado é
`DZ23_MAIL_TRANSPORT=smtp`, e o verificador de topologia falha fechado se uma
dessas variáveis voltar ao compose. Os nomes AWS usados pelo `rustfs-init`
continuam restritos ao cliente S3 compatível local do armazenamento; eles não
habilitam o transporte de e-mail.

EVIDENCE: `pnpm topology:verify` -> `violations=0`, exit 0; inspeção do JSON
materializado confirmou `DZ23_MAIL_TRANSPORT=smtp` e ausência de
`AWS_ACCESS_KEY*`, `AWS_SECRET*`, `AWS_SES_ENDPOINT`, `AWS_SNS_ENDPOINT` e
`SNS_SIGNATURE_VERIFICATION` no serviço `usesend`. Isso reforça o default
seguro do compose, mas não substitui a prova de egress na OCI.
