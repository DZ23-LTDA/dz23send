# DZ23SEND — Decisões do dono

Registro das decisões do dono. Vale acima do Plano e da Matriz. Copiar para `app/docs/dz23/OWNER-DECISIONS.md` no início da execução.

| Data | Decisão | Origem |
|---|---|---|
| 12/12/2026 | Operação própria, sem depender de terceiros; referências: Resend (envio) e ImprovMX (encaminhamento). | Dono, chat |
| 12/12/2026 | Caixas de e-mail (webmail, IMAP, JMAP) entram no primeiro lançamento pago, junto de Envio e Encaminhamento. | Dono, chat |
| 12/12/2026 | Stripe é o processador de pagamento dos planos dos clientes, isolado no serviço de billing; cobrança manual (Pix/transferência) como contingência. Única exceção de terceiro no runtime. | Dono, chat |
| 12/12/2026 | Repositório oficial: fork público github.com/DZ23-LTDA/dz23send (upstream usesend/useSend). | Dono, chat |
| 13/12/2026 | Posicionamento comercial: a DZ23 venderá serviços próprios em três módulos — envio transacional/API/SMTP (categoria Resend), encaminhamento MX/aliases (categoria ImprovMX) e caixas próprias/webmail/IMAP/JMAP. As referências são de categoria; não haverá revenda, marca, relay ou dependência operacional desses fornecedores. | Dono, chat |
| 13/12/2026 | MCP entra como módulo opcional do ecossistema DZ23. A primeira versão autorizada é somente leitura, tenant-scoped, sem dependência do caminho de e-mail; ferramentas mutantes exigem aprovação específica. | Dono, chat |
| 18/12/2026 | **Supersede a decisão anterior sobre MCP:** o MCP deve ser operacional e tenant-scoped, permitindo que agentes de IA usem o DZ23 em projetos para consultar, criar e configurar recursos dos módulos Send, Forward e Mailbox. Ações destrutivas, credenciais, DNS, envio externo e billing exigem confirmação explícita, idempotência, auditoria e autorização do tenant; o e-mail não depende do MCP para operar. | Dono, chat |
| 20/12/2026 | AuditLog: retenção padrão indefinida, sem purge automático ou cascade de tenant, até decisão formal futura de prazo e procedimento de arquivamento. Exportação tenant-scoped, paginada e verificável permanece disponível para portabilidade e resposta a incidentes. | Dono, decisão autônoma autorizada |

## Defaults seguros autônomos — 23/12/2026

Estes defaults foram registrados para permitir execução local sem presumir
acesso, gasto, publicação, produção ou autorização de terceiros. Eles não
substituem uma decisão específica do dono quando a ação sair do ambiente
descartável ou alterar o escopo comercial.

| Pergunta | Default aplicado | Efeito prático |
|---|---|---|
| Q01 | Não solicitar liberação da porta 25 ainda. | F2/F4 externo permanece condicionado à autorização e à Oracle. |
| Q02 | PTR/FCrDNS não confirmado. | Não há alegação de capacidade de entrega externa. |
| Q03 | Região OCI não escolhida. | Fixtures locais usam dados sintéticos; LGPD/latência não são declaradas. |
| Q04 | RAM/disco OCI não confirmados. | O budget é contrato a medir, não capacidade prometida. |
| Q05 | Nenhum domínio real do piloto. | DNS e ACME usam fixtures; nenhuma alteração DNS é executada. |
| Q06 | T-A é a candidata de trabalho, não decisão de produção. | Postfix/Rspamd/política DZ23/Stalwart seguem sob spike e sem homologação externa. |
| Q07 | Stalwart Community somente. | Nenhum recurso pago/Enterprise é assumido; recurso ausente bloqueia a aceitação correspondente. |
| Q08 | AGPL com oferta de fonte correspondente obrigatória. | Release público fica condicionado à auditoria SPDX e mecanismo de source offer. |
| Q09 | Stripe somente em modo de teste; fiscal e métodos live não decididos. | Sem cobrança real, nota fiscal ou promessa de método de pagamento. |
| Q10 | Preços, cotas e margem não publicados. | Hard caps técnicos conservadores; nenhum preço inventado. |
| Q11 | Sem IP extra/dedicado. | Não separar classes de tráfego nem prometer reputação dedicada. |
| Q12 | Sem host alternativo. | Negação de porta 25/PTR mantém F2/F4 bloqueados, sem relay de terceiro. |
| Q13 | Textos legais são rascunhos técnicos. | Não declarar conformidade jurídica nem publicar como revisão jurídica concluída. |
| Q14 | Suporte piloto sem SLA. | Status page é informativa e não promete disponibilidade ou suporte 24x7. |
| Q15 | EAI, DANE/DNSSEC e PWA/offline ficam fora do primeiro lançamento. | Expansão futura, sem flags ou promessas ativas. |
| Q16 | Antivírus não é alegado como ativo até existir scanner local comprovado. | Uploads seguem limites/sanitização; produção exige decisão e evidência de AV. |
| Q17 | Fallback de busca local DZ23 é a autoridade para normalização pt-BR. | Stalwart permanece store/FTS primário; fallback é medido e sem SaaS externo. |
| Q18 | Importação de caixas é expansão, não requisito do primeiro corte. | Não executar cutover de IMAP real sem autorização. |
| Q19 | Sem delisting, SNDS, JMRP ou FBL externos. | Seed/reputação externa ficam desativados. |
| Q20 | Nenhum seed test em Gmail/Outlook/Yahoo. | Provedores externos só serão testados após autorização explícita. |

Esses defaults podem ser substituídos por decisão posterior do dono, com nova
entrada neste registro, ADR quando aplicável e atualização de versão/escopo.

As autorizações externas Q01–Q20 continuam **PENDENTE** até haver
insumo/autorização específica. `DEFAULT SEGURO` libera apenas trabalho local;
não autoriza porta 25, PTR, OCI, DNS real, Stripe live, provedores externos,
delisting, canário, cobrança ou publicação jurídica.
