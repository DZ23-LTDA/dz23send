# Onboarding DZ23SEND

Este guia descreve a configuração do piloto sem prometer entrega em Inbox,
alta disponibilidade ou recursos externos ainda não homologados.

## 1. Convite e tenant

1. Acesse o convite recebido e confirme o tenant correto.
2. Crie uma chave de API com o menor escopo necessário.
3. Para agentes, comece com uma chave `MCP_READ`. Use `MCP_WRITE` somente para
   operações aprovadas, com confirmação e `idempotencyKey`.

## 2. Domínio e DNS

1. Abra **Domains → Add domain** e informe o domínio que você controla.
2. Publique exatamente os registros DNS exibidos pelo painel.
3. Mantenha SPF, DKIM e DMARC no mesmo domínio de envio; não substitua um
   registro SPF existente por dois registros SPF.
4. Aguarde a verificação e confirme o status no painel antes de enviar.

### Guias por registrador

O nome dos menus muda por registrador; em todos os casos, use o editor de DNS
da zona autoritativa e copie os valores apresentados pelo painel DZ23. Não
invente valores de SPF, DKIM ou DMARC.

| Registrador/provedor | Caminho operacional                                                      | Verificação                                            |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| Cloudflare           | **DNS → Records → Add record**; confirme que o registro não está proxied | confira o nameserver autoritativo e aguarde propagação |
| Route 53             | **Hosted zones → zona → Create record**                                  | confira a zona hospedada autoritativa e o TTL          |
| GoDaddy              | **My Products → DNS → Manage Zones → Add**                               | confira que o host não duplicou o domínio              |
| Namecheap            | **Domain List → Manage → Advanced DNS → Add New Record**                 | confira o host e o TTL exibidos                        |

Se o domínio usa outro registrador, procure a mesma função de gerenciamento da
zona. O aceite HTTP da API não garante aceite pelo MX remoto nem colocação em
Inbox; consulte eventos e logs para cada destinatário.

## 3. API, SMTP e webhooks

- Contrato OpenAPI: `/api/v1/doc`.
- Swagger UI: `/api/v1/ui`.
- Endpoint MCP: `/mcp` (Streamable HTTP, tenant derivado da chave).
- Use `Idempotency-Key` para cada envio lógico.
- Valide a assinatura dos webhooks antes de processar o evento e registre o
  identificador de deduplicação.

Exemplos de payload e limites estão em [`PUBLIC-API.md`](PUBLIC-API.md). Chaves
e valores de DNS nunca devem ser commitados no repositório ou enviados ao
frontend.

## 4. Caixas e recebimento

Quando habilitado no tenant, configure a caixa pelo painel e use os dados
mediados pelo DZ23. O painel é a autoridade para o hostname público e para
qualquer porta alternativa; os valores de laboratório não são valores de
produção.

- **SMTP submission:** use o hostname exibido pelo tenant, porta `587` com
  STARTTLS ou `465` com TLS implícito. As portas alternativas suportadas pela
  instalação são `2587` e `2465` quando o painel as exibir. O usuário é o
  identificador SMTP fornecido pelo DZ23 e a senha é uma credencial criada para
  o tenant; não use credencial administrativa.
- **IMAP:** use o hostname exibido, porta `993` com TLS. O cliente deve validar
  o certificado e autenticar como a caixa. Não desative validação TLS em
  produção.
- **JMAP:** use HTTPS no hostname exibido e o endpoint `/jmap/session` para
  descobrir a sessão da própria caixa; as chamadas de Mail usam a conta
  retornada pela sessão. Nunca envie credencial de administrador ao navegador.

Encaminhamento, aliases e caixas são superfícies distintas; confirme o destino
antes de ativar uma regra.

## 5. Validação inicial

- Envie uma mensagem para um endereço controlado.
- Confirme o evento de aceite, o evento de entrega e os headers recebidos.
- Teste uma falha deliberada com uma chave revogada e confirme que ela é
  negada.
- Registre tenant, horário, `messageId` e resultado; nunca registre o corpo da
  mensagem ou segredos.
