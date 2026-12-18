# Auditoria SEO técnico, UX/UI e CRO — 2026-12-18

## Escopo

Superfície pública de `apps/marketing`, com foco em indexação, idioma,
semântica dos CTAs e clareza comercial sem inventar preços ainda pendentes de
Q10.

## Alterações implementadas

- `lang="pt-BR"`, metadata base e Open Graph com imagem própria.
- JSON-LD `SoftwareApplication` com organização DZ23.
- `robots.txt` e `sitemap.xml` estáticos, incluindo as seis rotas públicas.
- Página `/docs` adicionada para evitar que os CTAs de documentação caiam em
  404 quando `NEXT_PUBLIC_DOCS_URL` não estiver configurado.
- Canonical e `og:url` específicos nas páginas internas.
- CTAs convertidos para links sem elementos interativos aninhados.
- Copy principal e calculadora ajustados para português e volume, sem preço
  não aprovado.
- Removidas as chamadas externas de runtime do marketing: o script de
  Simple Analytics e a consulta à API do GitHub para estrelas. O link para o
  repositório permanece, mas a página não rastreia o visitante nem depende de
  uma API externa para renderizar.
- Política de privacidade alinhada ao comportamento real: removidas as
  referências a Simple Analytics e à coleta de métricas de analytics que não
  existem mais no marketing.

## Evidência local

- `pnpm --filter marketing lint` — exit 0.
- `pnpm --filter marketing build` — export estático concluído, incluindo
  `/robots.txt` e `/sitemap.xml`.
- Busca estática em `apps/marketing/src` e `apps/marketing/out` não encontrou
  `simpleanalyticscdn`, `api.github.com` ou `GITHUB_TOKEN`.
- A mesma busca no HTML exportado, incluindo `/privacy`, não encontrou
  referências residuais ao provedor removido.
- Auditoria axe-core 4.12.1 nas seis rotas públicas exportadas (`/`, `/docs`,
  `/privacy`, `/terms`, `/legal/source` e `/update/september-outage`) em
  390x1200: inicialmente a rota de atualização tinha `color-contrast` e
  `link-in-text-block` no link do repositório. O componente MDX foi corrigido
  com contraste adequado e sublinhado; a reexecução terminou com zero
  violações em todas as seis rotas, zero overflow horizontal e um `h1` por
  rota. As páginas legais tiveram `incomplete` de contraste fora do viewport,
  sem violações; não foram promovidas a PASS.
- Medição laboratorial Playwright no export estático, sem throttling de rede,
  em `/` e `/docs` nos viewports 390x844, 768x1024 e 1440x900: LCP/FCP
  observado de 120–444 ms, CLS `0`, DOMContentLoaded de 83–404 ms, load de
  110–1095 ms e nenhum overflow horizontal. Estes números são de laboratório
  local e não representam Lighthouse, 4G real ou RUM de produção.
- Build de verificação com `NEXT_PUBLIC_SITE_URL=https://marketing.dz23.test`,
  `NEXT_PUBLIC_APP_URL=https://app.dz23.test` e
  `NEXT_PUBLIC_DOCS_URL=https://docs.dz23.test` — HTML exportado contém
  `lang="pt-BR"`, JSON-LD, canonical por rota, Open Graph, sitemap com seis
  URLs e nenhum `localhost`.
- Navegador local Playwright em `/` e `/docs` — página inicial e documentação
  responderam `200`; snapshot acessível confirmou um `h1`, CTAs nomeados,
  menu mobile operável e ausência de overflow horizontal em 390px
  (`scrollWidth=375`, `clientWidth=375`). Imagens observadas no viewport
  carregaram sem erro e o console não registrou erro novo após reiniciar o
  servidor dev.
- Screenshots: `artifacts/seo-ux-cro-desktop.png` e
  `artifacts/seo-ux-cro-mobile.png`.
- axe-core 4.12.1, regras WCAG 2.0/2.1/2.2 A/AA: landing page sem violações
  em 1440x900 claro (`28` passes), 390x844 claro (`25` passes) e 1440x900
  escuro (`27` passes); `/docs` sem violações em 390x1200 (`23` passes).
  A paleta clara do bloco de código foi trocada de `catppuccin-latte` para
  `github-light` após o primeiro ensaio encontrar `color-contrast` sério.
- Navegação por teclado no export estático servido em `http://localhost:3001`:
  em 390x844, a landing percorreu `27/27` controles focáveis e `/docs.html`
  percorreu `9/9`; não houve controle sem estilo de foco. A verificação foi
  feita com Playwright e identificou os elementos pelo índice DOM para não
  colapsar links com o mesmo rótulo.

## Não verificado

Ainda não foram executados Lighthouse, teclado em todos os breakpoints,
leitor de tela, zoom/reflow, contraste revisado manualmente, métricas
LCP/INP/CLS de campo e funil real de conversão. A checagem de teclado acima é
somente uma verificação automatizada no viewport mobile do export estático.
Portanto, SEO/UX/CRO permanece `PARTIAL`, não `PASS`.

## Contrato do webmail autenticado

O contrato de medição do webmail autenticado está em
`docs/dz23/WEBMAIL-PERFORMANCE-BUDGET.md`. Ele define limites para LCP, INP,
CLS, TTFB, requests, bytes, busca e abertura de mensagem; os valores ainda
não estão aceitos como evidência do UX-001.
