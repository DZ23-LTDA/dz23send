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
