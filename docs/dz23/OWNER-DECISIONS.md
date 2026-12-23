# Decisões do dono — DZ23SEND V7

Data de abertura: 2026-12-12. Silêncio não é aprovação. Itens externos, comerciais, legais e irreversíveis permanecem bloqueados.

Fonte colável da sessão: `C:\Users\lmpra\Documents\Codex\DZ23dz23send\OWNER-DECISIONS.md`. As decisões registradas ali foram reconciliadas abaixo; defaults seguros autônomos foram aplicados para permitir trabalho local sem liberar ações externas.

| Data | Decisão reconciliada | Estado |
|---|---|---|
| 13/12/2026 | A DZ23 venderá três módulos próprios: Send/API/SMTP (categoria Resend), Forward/MX (categoria ImprovMX) e Mailbox/webmail/IMAP/JMAP. As referências não são dependências, marcas revendidas ou relay externo. | REGISTRADA; preços e franquias continuam Q19 |
| 13/12/2026 | MCP entra como módulo opcional do ecossistema DZ23; a v1 histórica era somente leitura, tenant-scoped e sem dependência do caminho de e-mail. | SUPERSEDIDA pela decisão operacional de 18/12 |
| 18/12/2026 | **SUPERCEDIDA pela decisão operacional:** MCP tenant-scoped deve permitir que agentes de IA consultem, criem e configurem recursos de Send, Forward e Mailbox. Ações destrutivas, DNS, credenciais, envio externo e billing exigem confirmação explícita, idempotência e auditoria; o e-mail continua independente do MCP. | REGISTRADA; exige ADR/Plano V8 e implementação por fatias |
| 20/12/2026 | AuditLog: retenção padrão indefinida, sem purge automático ou cascade de tenant, até decisão futura de prazo e procedimento de arquivamento. Exportação tenant-scoped, paginada e verificável permanece disponível. | REGISTRADA; default seguro aprovado |

| ID | Pergunta | Impacto | Resposta | Estado |
|---|---|---|---|---|
| Q01 | Autoriza exceção TCP25 egress na Oracle? | F2/F4 | Não autorizar ainda; somente fixture local | DEFAULT SEGURO |
| Q02 | IP reservado tem PTR/rDNS configurável? | entrega direta | Não confirmado | DEFAULT SEGURO |
| Q03 | Região/tenancy OCI aprovados? | LGPD/custo | Não escolher sem inventário/autorização | DEFAULT SEGURO |
| Q04 | 12 GiB + disco inventariado estão confirmados? | F0-S8 | Não confirmado; medir antes de prometer | DEFAULT SEGURO |
| Q05 | Domínio e subdomínio piloto autorizados? | DNS/F2 | Nenhum domínio real; usar fixture sintética | DEFAULT SEGURO |
| Q06 | Topologia após F0-S3? | arquitetura | T-A como candidata de trabalho, não decisão de produção | DEFAULT SEGURO |
| Q07 | Stalwart Community ou Enterprise se recurso exigir? | licença/custo | Community somente; recurso ausente bloqueia aceite | DEFAULT SEGURO |
| Q08 | Estratégia AGPL e oferta de fonte aprovadas? | F4 | Source offer e auditoria SPDX obrigatórias antes de release | DEFAULT SEGURO |
| Q09 | Metas SLO/RPO/RTO aprovadas após benchmark? | operação | Medir primeiro; não publicar SLA | DEFAULT SEGURO |
| Q10 | Cota, retenção e antiabuso iniciais? | produto | Caps técnicos conservadores; preços não publicados | DEFAULT SEGURO |
| Q11 | Classes de tráfego compartilharão IP? | reputação | Sem IP dedicado; nenhuma reputação é prometida | DEFAULT SEGURO |
| Q12 | Política de postmaster/abuse/DMARC/TLS-RPT? | correio | Baseline local documentado; sem publicação externa | DEFAULT SEGURO |
| Q13 | Provedores e origens autorizados para F2? | ação externa | Nenhum provedor/origem real autorizado | DEFAULT SEGURO |
| Q14 | Delisting/FBL/SNDS/JMRP autorizado? | ação externa | Não autorizado; seed externo desligado | DEFAULT SEGURO |
| Q15 | Storage de anexos: Stalwart ou MinIO/OCI privado? | F1 | Stalwart/blob privado como default local, sem OCI | DEFAULT SEGURO |
| Q16 | Identidade por caixa: OIDC local ou credencial cifrada? | segurança | Credencial cifrada server-side e revogável | DEFAULT SEGURO |
| Q17 | Busca pt-BR em Stalwart ou fallback local? | F0-S10 | Fallback local DZ23 para normalização; Stalwart como store/FTS primário | DEFAULT SEGURO |
| Q18 | Importação de entrada no lançamento? | escopo | Expansão posterior; sem cutover IMAP real | DEFAULT SEGURO |
| Q19 | Política comercial, preços e franquias? | F3 | Não publicar até benchmark e decisão comercial | DEFAULT SEGURO |
| Q20 | Autoriza canário, DNS, cobrança e rollback de F4? | lançamento | Não autorizar ações externas; somente dry-run local | DEFAULT SEGURO |

EVIDENCE: defaults seguros registrados nesta revisão; nenhuma ação externa, cobrança, DNS, canário ou publicação foi autorizada. As autorizações externas Q01–Q20 continuam **PENDENTE** até haver insumo/autorização específica; `DEFAULT SEGURO` só libera trabalho local. F2–F4 continuam sem PASS até homologação correspondente.
