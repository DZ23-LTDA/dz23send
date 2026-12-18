# DZ23SEND — orçamento de performance do webmail

Estado: `CONTRACT_ONLY` — os limites abaixo são o contrato de medição do UX-001; não são evidência de que o runtime atual já os cumpre.

## Escopo

O contrato cobre a rota autenticada `/mailbox` no build de produção, com uma fixture sintética de dois tenants e mensagens sem dados pessoais. A execução deve ser repetida nos três viewports:

| Perfil  | Viewport CSS | Rede/dispositivo de referência              |
| ------- | -----------: | ------------------------------------------- |
| Mobile  |    390 × 844 | CPU 4×, Fast 3G                             |
| Tablet  |   768 × 1024 | CPU 4×, Fast 3G                             |
| Desktop |   1280 × 720 | CPU 4×, 10 Mbps down / 5 Mbps up, 40 ms RTT |

## Limites de aceitação

Os limites são avaliados por execução e por viewport. Uma execução só pode ser promovida para evidência UX-001 se não houver violação crítica e se os valores brutos forem preservados em artefato sanitizado.

| Medida               |                      Limite | Método                                       | Estado atual                |
| -------------------- | --------------------------: | -------------------------------------------- | --------------------------- |
| LCP                  |                     ≤ 2.5 s | `PerformanceObserver` + trace                | `NOT_TESTED` neste contrato |
| INP                  |                    ≤ 200 ms | `PerformanceObserver` em ações críticas      | `NOT_TESTED` neste contrato |
| CLS                  |                      ≤ 0.10 | `PerformanceObserver`                        | `NOT_TESTED` neste contrato |
| TTFB                 |                    ≤ 800 ms | Navigation Timing                            | `NOT_TESTED` neste contrato |
| Requests da rota     |                        ≤ 80 | lista de requests do trace                   | `NOT_TESTED` neste contrato |
| Transferência total  |                   ≤ 1.5 MiB | recursos transferidos no trace               | `NOT_TESTED` neste contrato |
| Busca no painel      |                p95 ≤ 500 ms | 20 buscas sintéticas, excluindo bootstrap    | `NOT_TESTED` neste contrato |
| Abertura de mensagem |                p95 ≤ 500 ms | 20 aberturas sintéticas, excluindo bootstrap | `NOT_TESTED` neste contrato |
| Overflow horizontal  | `scrollWidth = clientWidth` | DOM após estabilização                       | `NOT_TESTED` neste contrato |

## Ações críticas

O ensaio deve medir pelo menos: abrir mensagem, voltar à lista, marcar como lida, favoritar, arquivar, filtrar por etiqueta, abrir compositor, salvar rascunho e alternar pasta. Cada ação deve registrar início, fim, sucesso/erro e console.

## Evidência obrigatória

O artefato sanitizado deve conter:

- SHA do commit e data/hora UTC;
- versão do navegador, Node/pnpm e sistema;
- viewport, emulação de CPU/rede e fixture utilizada;
- métricas brutas por viewport e p95 das ações;
- contagem de requests/bytes;
- resultado axe com `violations`, `incomplete` e `passes`;
- caminho e SHA-256 do trace Playwright;
- console e falhas de rede;
- revisão manual de teclado, foco, zoom de 200% e reflow.

Trace, screenshots e dumps brutos ficam fora do Git quando contiverem dados de runtime. O repositório deve conter apenas o relatório sanitizado e o hash do artefato.

## Limitações conhecidas

Este contrato não comprova WCAG 2.2 AA, performance de campo, comportamento em clientes IMAP/JMAP nem o significado de “3 em 1”. A aceitação do UX-001 continua `PARTIAL` até uma execução autenticada reproduzível, revisão manual e revisão independente.
