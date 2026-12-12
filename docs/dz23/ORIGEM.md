# Origem e rastreabilidade — DZ23SEND

Status: `F0-01 concluído`; `F0-02 bloqueado por evidência ausente`; `F0-03 inventário inicial`.

## Repositório de trabalho

- Upstream: `https://github.com/usesend/useSend.git`
- Tag de origem: `v1.11.0`
- SHA verificado: `6d8882699ba8c9ff1f7d5b903f546ab386c9d7a6`
- Branch local: `dz23/main`
- Remote local: `upstream`
- Cópia de comparação: `C:\Users\lmpra\Documents\Codex\DZ23dz23send\useSend-main` (somente leitura)
- Licença declarada no plano: AGPL-3.0; o arquivo `LICENSE` está presente na árvore clonada.

EVIDENCE: `git ls-remote --tags https://github.com/usesend/useSend.git v1.11.0` → SHA `6d8882699ba8c9ff1f7d5b903f546ab386c9d7a6`.

EVIDENCE: `git -C app status --short --branch` → `## dz23/main`, sem alterações.

EVIDENCE: `git -C app log -1 --format='%H %s %D'` → SHA exato, tag `v1.11.0` e commit de origem registrados.

EVIDENCE: `Get-Content app/.nvmrc` → `24.22.3`.

## Comparação com o ZIP da V1

O objetivo exige comparar a tag com um ZIP cujo SHA-256 começa por `db7b5e4d` e termina em `68c3`.
Nenhum arquivo `.zip` correspondente está presente no workspace atual; a cópia `useSend-main`
é uma árvore extraída, não o ZIP original. A comparação criptográfica e a lista de diferenças ficam
`BLOCKED` até o ZIP ser disponibilizado.

EVIDENCE: `Test-Path .\\dz23send-plano-completo-v1.zip` → `False`; nenhum ZIP foi encontrado no workspace.

## Inbound e MCP na origem

A busca inicial na tag não encontrou módulo MCP nem implementação de inbound. O README marca
Inbound como item pendente. Há somente ocorrências genéricas de `receive/received` em SMTP,
mensagens e testes; isso não prova inbound/encaminhamento de produto.

EVIDENCE: `rg -n -i 'inbound|receiv|mcp' app/apps app/packages app/README.md` → README com `Inbound email` pendente; nenhum caminho `apps/mcp-server` ou `apps/inbound` na origem.

## Limites preservados

- A cópia `useSend-main` não deve ser editada nem executada como repositório de trabalho.
- Não instalar o CLI `entire` nem aceitar hooks novos do repositório.
- Não fazer push, tag, release, deploy, DNS, AWS real ou uso de segredo nesta fase.
