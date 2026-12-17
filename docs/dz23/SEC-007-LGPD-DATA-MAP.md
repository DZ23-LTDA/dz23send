# SEC-007 — Mapa de dados e controles LGPD

Status: `PARTIAL` — mapa técnico e fluxo operacional documentados; aprovação jurídica, DPA e ensaio completo de titular ainda pendentes.

Este documento é um inventário técnico, não parecer jurídico nem declaração de conformidade. A base legal, papéis contratuais, prazos definitivos e subprocessadores precisam de aprovação do proprietário e assessoria competente.

## Papéis e escopo provisórios

| Ator                                      | Papel provisório                                     | Decisão pendente                                 |
| ----------------------------------------- | ---------------------------------------------------- | ------------------------------------------------ |
| Cliente que cria tenant e envia mensagens | provável controlador dos dados de seus destinatários | confirmar contrato e instruções                  |
| DZ23SEND                                  | provável operador/provedor do serviço                | confirmar papel por produto e tratamento próprio |
| Usuários administradores                  | pessoas autorizadas pelo controlador                 | definir autorização e prova de identidade        |
| Oracle/host aprovado                      | infraestrutura/subprocessador potencial              | DPA, região, transferência e retenção            |
| Stripe                                    | subprocessador de cobrança potencial                 | DPA, campos enviados e retenção                  |
| registrador/CA/DNS                        | infraestrutura de domínio potencial                  | confirmar escopo e contratos                     |

## Mapa de dados

| Classe               | Exemplos                               | Origem                 | Uso                                | Retenção proposta                       | Controles                                        |
| -------------------- | -------------------------------------- | ---------------------- | ---------------------------------- | --------------------------------------- | ------------------------------------------------ |
| Conta/identidade     | email, user ID, sessão, role           | usuário/admin          | autenticação e autorização         | ciclo da conta + prazo legal            | sessão, hash/secret, auditoria                   |
| Tenant/configuração  | domínio, aliases, módulos, limites     | administrador          | roteamento e cobrança              | ciclo do tenant + export/retention      | tenant scope, RBAC, RLS/queries                  |
| Conteúdo de mensagem | headers, corpo, anexos, busca          | remetente/destinatário | mailbox, entrega e busca           | definido pelo controlador               | criptografia, acesso, legal hold, logs redigidos |
| Destinatários        | endereço, status, bounce/complaint     | envio/provedor         | entrega, supressão e reputação     | mínimo necessário por política aprovada | minimização, suppression, acesso tenant          |
| Operação/auditoria   | eventos, IP/origem, queue ID, decisões | sistema/operador       | segurança, suporte e reconciliação | classe de auditoria aprovada            | redaction, integridade, acesso restrito          |
| Cobrança             | customer/payment reference, ledger     | cliente/Stripe         | plano, cobrança e reconciliação    | legal/financeiro, confirmar             | idempotência, sem PAN, least privilege           |

## Direitos e fluxo de solicitação

1. Receber solicitação pelo canal autenticado do próprio DZ23SEND, vinculada ao tenant.
2. Verificar identidade e autoridade sem aceitar pedido apenas por email não autenticado.
3. Classificar acesso, correção, eliminação, portabilidade, oposição ou restrição.
4. Registrar ticket e prazo acordado; não apagar dados sob legal hold, disputa ou obrigação legal sem decisão autorizada.
5. Executar consulta/exportação/alteração por tenant e revisar amostra antes de entregar.
6. Aplicar exclusão em DB, mailbox, objetos, índices, cache, filas e logs conforme a política aprovada; registrar exceções.
7. Comunicar resultado, dados não eliminados e motivo documentado; fechar com auditoria redigida.

## Retenção e exclusão

- Cada classe deve receber prazo aprovado pelo controlador e requisito legal aplicável.
- Conteúdo de mailbox, spool, outbox, anexos, índices e backups precisa de uma política coerente; apagar somente a linha principal não é exclusão completa.
- Legal hold suspende expurgo dentro do escopo, com auditoria e revisão de autoridade.
- Backups têm janela própria e precisam de expiração verificável; não prometer eliminação imediata de cópias imutáveis sem validar a tecnologia.
- Logs não devem armazenar corpo, tokens, chaves ou PII além do necessário para auditoria.

## Incidente e ANPD

- Classificar incidente, dados/classes afetados, tenants, janela e contenção.
- Preservar evidência redigida, revogar credenciais afetadas e limitar acesso.
- Avaliar risco e obrigação de comunicação com o controlador e autoridade competente conforme orientação jurídica vigente.
- Não prometer comunicação à ANPD ou prazo legal sem aprovação responsável.

## Subprocessadores e região

Inventário técnico atual a validar: Oracle/host aprovado, Stripe, registrador/DNS, CA/TLS, provedores de email eventualmente habilitados. Para cada item faltam contrato/DPA, região, finalidade, dados enviados, transferência internacional, retenção, exclusão e mecanismo de auditoria.

## Evidência e lacunas

- Páginas de privacidade/termos e schemas fornecem referências técnicas, mas não substituem DPA nem base legal aprovada.
- O fluxo de solicitação ainda não foi executado com caso sintético de acesso, exportação e exclusão multi-recurso.
- Faltam decisão do proprietário sobre papéis, prazos por classe, regiões, subprocessadores e canal de identidade.
- SEC-007 deve permanecer `PARTIAL` até revisão jurídica/owner e ensaio auditado.
