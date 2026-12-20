# DZ23SEND Public API

The public API contract is generated at runtime from the same schemas used to
validate requests:

- OpenAPI JSON: `/api/v1/doc`
- Swagger UI: `/api/v1/ui`

The document is OpenAPI 3.1. A minimal send request is:

```bash
curl -X POST "$DZ23SEND_URL/api/v1/emails" \
  -H "Authorization: Bearer $DZ23SEND_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: demo-send-001" \
  -d '{
    "from": "sender@verified.example",
    "to": ["recipient@example.net"],
    "subject": "DZ23SEND API smoke test",
    "text": "This request exercises the DZ23SEND send API."
  }'
```

The operation requires a Bearer API key. `Idempotency-Key` is optional but
recommended for every logical send; the OpenAPI document describes the replay,
payload-mismatch, and in-flight conflict behavior of that header.

The response records acceptance by DZ23. Remote-MX acceptance and Inbox
placement are separate delivery states and must be verified through delivery
events; a successful HTTP response is not an Inbox guarantee.

## MCP para agentes de IA

O endpoint MCP usa Streamable HTTP em `/mcp` e aceita uma chave Bearer criada
para o tenant. A chave `MCP_READ` permite diagnóstico e consultas; a chave
`MCP_WRITE` também permite as ferramentas de configuração publicadas. O tenant
é derivado exclusivamente da chave autenticada: `tenantId`, `teamId` ou
qualquer escopo equivalente enviado pelo modelo não altera a autorização.

Exemplo de configuração genérica de um cliente MCP:

```json
{
  "mcpServers": {
    "dz23send": {
      "url": "https://SEU-DOMINIO-DZ23/mcp",
      "headers": {
        "Authorization": "Bearer ${DZ23_MCP_API_KEY}"
      }
    }
  }
}
```

Use `MCP_READ` para começar com menor privilégio. Operações mutantes exigem
`MCP_WRITE`, uma ferramenta nomeada, `confirm: true` e `idempotencyKey`; envio,
DNS/MX, credenciais, exclusão e billing continuam sujeitos a confirmação
explícita e auditoria. Segredos nunca são retornados pela descoberta de
capabilities e conteúdo de mensagens é tratado como não confiável.

O primeiro passo recomendado para um agente é chamar `get_capabilities`. A
resposta lista somente as ferramentas habilitadas para a permissão e os
módulos do tenant autenticado. O MCP não acessa banco, Redis, Stalwart,
Postfix, filesystem ou containers diretamente; se o processo MCP estiver
desligado, os caminhos normais de Send, Forward e Mailbox continuam sendo a
autoridade operacional.

O contrato operacional completo, incluindo limites, confirmação, idempotência,
auditoria e critérios ainda pendentes de homologação, está em
[`MCP-OPERATIONAL-PLAN.md`](MCP-OPERATIONAL-PLAN.md).
