# Decisões do dono — DZ23SEND V7

Data de abertura: 2026-12-12. Silêncio não é aprovação. Itens externos, comerciais, legais e irreversíveis permanecem bloqueados.

Fonte colável da sessão: `C:\Users\lmpra\Documents\Codex\DZ23dz23send\OWNER-DECISIONS.md`. As cinco decisões registradas ali foram reconciliadas abaixo; as perguntas Q01–Q20 continuam pendentes.

| Data | Decisão reconciliada | Estado |
|---|---|---|
| 13/12/2026 | A DZ23 venderá três módulos próprios: Send/API/SMTP (categoria Resend), Forward/MX (categoria ImprovMX) e Mailbox/webmail/IMAP/JMAP. As referências não são dependências, marcas revendidas ou relay externo. | REGISTRADA; preços e franquias continuam Q19 |
| 13/12/2026 | MCP entra como módulo opcional do ecossistema DZ23; a v1 autorizada é somente leitura, tenant-scoped e sem dependência do caminho de e-mail. Ferramentas mutantes ficam pendentes de aprovação específica. | REGISTRADA; mutações pendentes |
| 18/12/2026 | **SUPERCEDIDA pela decisão operacional:** MCP tenant-scoped deve permitir que agentes de IA consultem, criem e configurem recursos de Send, Forward e Mailbox. Ações destrutivas, DNS, credenciais, envio externo e billing exigem confirmação explícita, idempotência e auditoria; o e-mail continua independente do MCP. | REGISTRADA; exige ADR/Plano V8 e implementação por fatias |
| 20/12/2026 | AuditLog: retenção padrão indefinida, sem purge automático ou cascade de tenant, até decisão futura de prazo e procedimento de arquivamento. Exportação tenant-scoped, paginada e verificável permanece disponível. | REGISTRADA; default seguro aprovado |

| ID | Pergunta | Impacto | Resposta | Estado |
|---|---|---|---|---|
| Q01 | Autoriza exceção TCP25 egress na Oracle? | F2/F4 | — | PENDENTE |
| Q02 | IP reservado tem PTR/rDNS configurável? | entrega direta | — | PENDENTE |
| Q03 | Região/tenancy OCI aprovados? | LGPD/custo | — | PENDENTE |
| Q04 | 12 GiB + disco inventariado estão confirmados? | F0-S8 | — | PENDENTE |
| Q05 | Domínio e subdomínio piloto autorizados? | DNS/F2 | — | PENDENTE |
| Q06 | Topologia após F0-S3? | arquitetura | — | PENDENTE |
| Q07 | Stalwart Community ou Enterprise se recurso exigir? | licença/custo | — | PENDENTE |
| Q08 | Estratégia AGPL e oferta de fonte aprovadas? | F4 | — | PENDENTE |
| Q09 | Metas SLO/RPO/RTO aprovadas após benchmark? | operação | — | PENDENTE |
| Q10 | Cota, retenção e antiabuso iniciais? | produto | — | PENDENTE |
| Q11 | Classes de tráfego compartilharão IP? | reputação | — | PENDENTE |
| Q12 | Política de postmaster/abuse/DMARC/TLS-RPT? | correio | — | PENDENTE |
| Q13 | Provedores e origens autorizados para F2? | ação externa | — | PENDENTE |
| Q14 | Delisting/FBL/SNDS/JMRP autorizado? | ação externa | — | PENDENTE |
| Q15 | Storage de anexos: Stalwart ou MinIO/OCI privado? | F1 | — | PENDENTE |
| Q16 | Identidade por caixa: OIDC local ou credencial cifrada? | segurança | — | PENDENTE |
| Q17 | Busca pt-BR em Stalwart ou fallback local? | F0-S10 | — | PENDENTE |
| Q18 | Importação de entrada no lançamento? | escopo | — | PENDENTE |
| Q19 | Política comercial, preços e franquias? | F3 | — | PENDENTE |
| Q20 | Autoriza canário, DNS, cobrança e rollback de F4? | lançamento | — | PENDENTE |

EVIDENCE: não há respostas do dono registradas nesta revisão; F2–F4 não podem ser marcados PASS.
