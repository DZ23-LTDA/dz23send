# Política de egress — DZ23SEND V5/V6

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

F0-S6 precisa aplicar nftables/policy de rede Docker em fixture descartável, testar tráfego permitido e bloqueado, coletar log/pcap sanitizado e inventariar SDKs transitivos. Até então: `NOT_TESTED`.

EVIDENCE: `rg -n "RESEND|IMPROVMX" apps/web package.json turbo.json packages` → nenhum uso ativo encontrado no caminho web revisado; isso não substitui prova de egress.
