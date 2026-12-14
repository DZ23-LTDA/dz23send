# DZ23SEND — Glossário operacional

Este glossário fixa o significado dos termos usados na arquitetura, no correio e nos gates de operação do DZ23SEND.

| Termo | Definição no DZ23SEND |
|---|---|
| **MTA** | Mail Transfer Agent: serviço que aceita, enfileira e transfere mensagens SMTP entre domínios. |
| **MX** | Mail Exchanger: registro DNS que aponta os servidores responsáveis por receber mensagens de um domínio. |
| **LDA** | Local Delivery Agent: componente que entrega uma mensagem ao armazenamento local de uma caixa. |
| **LMTP** | Local Mail Transfer Protocol: variante local de SMTP usada para entregar mensagens a um store sem assumir relay externo. |
| **JMAP** | JSON Meta Application Protocol: API JSON padronizada para sessões, e-mail, submissão, contatos e recursos relacionados. |
| **IMAP** | Internet Message Access Protocol: protocolo para consultar e alterar mensagens e pastas remotamente. |
| **Sieve** | Linguagem de filtragem executada no caminho de entrega; no DZ23 os filtros do webmail são compilados para Sieve autorizado. |
| **SRS** | Sender Rewriting Scheme: reescrita do envelope sender para preservar SPF durante forwarding. |
| **ARC** | Authenticated Received Chain: cadeia assinada que registra resultados de autenticação recebidos e permite avaliar mensagens encaminhadas. |
| **DKIM** | DomainKeys Identified Mail: assinatura criptográfica dos cabeçalhos/corpo, validada pela chave pública publicada no DNS. |
| **DMARC** | Domain-based Message Authentication, Reporting and Conformance: política que combina alinhamento de SPF/DKIM com ação e relatórios. |
| **SPF** | Sender Policy Framework: política DNS que autoriza hosts a usar um domínio no envelope sender. |
| **DSN** | Delivery Status Notification: notificação padronizada de status de entrega, incluindo bounces; nunca deve gerar backscatter para remetente forjado. |
| **FBL** | Feedback Loop: relatório de reclamações de spam fornecido por um provedor autorizado. |
| **RBL** | Realtime Block List, também chamada DNSBL: lista DNS de endereços ou redes associados a abuso ou má reputação. |
| **PTR** | Registro DNS reverso que mapeia um endereço IP para um nome; participa da higiene de identidade do MTA. |
| **HELO** | Comando SMTP legado que anuncia o nome do cliente; `EHLO` é a forma estendida que anuncia capacidades. |
| **EAI** | Email Address Internationalization: suporte a endereços e cabeçalhos internacionalizados, normalmente associado a SMTPUTF8. |
| **MTA-STS** | Política DNS/HTTPS que exige TLS validado para conexões SMTP entre MTAs e reduz downgrade/interceptação. |
| **TLS-RPT** | Relatório de falhas de TLS para SMTP, publicado por domínio para observabilidade de MTA-STS/DANE. |
| **DANE** | DNS-based Authentication of Named Entities: associação de certificados TLS a DNSSEC por registros TLSA. |
| **SLO** | Service Level Objective: meta mensurável de serviço, como latência ou disponibilidade; não é promessa sem medição. |
| **RTO** | Recovery Time Objective: tempo máximo objetivo para restaurar um serviço após incidente. |
| **RPO** | Recovery Point Objective: quantidade máxima de dados que se admite perder em um incidente. |

## Limites de interpretação

- Uma mensagem aceita pelo MTA não significa entrega remota nem chegada à Inbox.
- Uma verificação local ou em fixture não prova DNS, reputação, TCP/25, Oracle ou produção.
- `PASS` na matriz exige o ensaio definido para o requisito; a presença deste glossário não promove outros gates.
