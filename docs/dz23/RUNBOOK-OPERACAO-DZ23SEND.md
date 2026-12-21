# Runbook de operação DZ23SEND

## Princípios

- O lançamento piloto opera como **single VM** até que disponibilidade e
  recuperação sejam medidas. Não anunciar HA ou SLA de crédito.
- Dados, logs e comandos devem permanecer tenant-scoped e sem corpo de email.
- Qualquer ação de produção, DNS, cobrança ou segredo exige autorização
  explícita e registro de auditoria.

## Triagem

1. Identifique o tenant, componente, horário e `correlationId`.
2. Verifique health/readiness e o erro estruturado; não copie tokens ou PII no
   ticket.
3. Separe o sintoma por módulo: Send, Forward ou Mailbox.
4. Consulte logs e eventos do próprio tenant; não use uma credencial de outro
   tenant para confirmar o incidente.
5. Se houver risco de duplicidade, pare o reprocessamento e preserve a chave de
   idempotência antes de tentar novamente.

## Ações seguras

- **Envio pendente:** conferir estado do outbox e idade da fila; não reenviar
  sem verificar idempotência.
- **Forwarding:** conferir regra, destino e reconciliação; não alterar MX como
  primeira resposta.
- **Mailbox:** conferir quota, estado da caixa e sincronização JMAP/IMAP; não
  remover mensagens para liberar espaço sem retenção aprovada.
- **MCP:** revogar a chave comprometida, preservar a auditoria e emitir uma
  chave nova com escopo mínimo. O modelo nunca define o tenant por parâmetro.

## Escalonamento e recuperação

- Falha de autenticação ou isolamento: tratar como incidente de segurança e
  interromper o fluxo afetado.
- Falha de entrega remota: registrar como aceite remoto separado de Inbox;
  não prometer colocação em Inbox.
- Falha de banco, spool ou restore: congelar mudanças, capturar evidência e
  executar o procedimento de backup/restore aprovado. O RTO/RPO só pode ser
  publicado depois de um drill medido.

## Encerramento

Registrar causa provável, impacto, tenants afetados, timeline, evidências,
rollback aplicado e ação preventiva. A página de status deve refletir somente
o estado observado; ausência de métrica não é disponibilidade.
