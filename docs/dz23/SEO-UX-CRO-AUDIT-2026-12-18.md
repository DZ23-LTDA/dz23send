# Auditoria SEO técnico, UX/UI e CRO — 2026-12-18

## Escopo

Superfície pública de `apps/marketing`, com foco em indexação, idioma,
semântica dos CTAs e clareza comercial sem inventar preços ainda pendentes de
Q10.

## Alterações implementadas

- `lang="pt-BR"`, metadata base e Open Graph com imagem própria.
- JSON-LD `SoftwareApplication` com organização DZ23.
- `robots.txt` e `sitemap.xml` estáticos, incluindo as cinco rotas públicas.
- Canonical e `og:url` específicos nas páginas internas.
- CTAs convertidos para links sem elementos interativos aninhados.
- Copy principal e calculadora ajustados para português e volume, sem preço
  não aprovado.

## Evidência local

- `pnpm --filter marketing lint` — exit 0.
- `pnpm --filter marketing build` — export estático concluído, incluindo
  `/robots.txt` e `/sitemap.xml`.
- Build de verificação com `NEXT_PUBLIC_SITE_URL=https://marketing.dz23.test`,
  `NEXT_PUBLIC_APP_URL=https://app.dz23.test` e
  `NEXT_PUBLIC_DOCS_URL=https://docs.dz23.test` — HTML exportado contém
  `lang="pt-BR"`, JSON-LD, canonical por rota, Open Graph, sitemap com cinco
  URLs e nenhum `localhost`.

## Não verificado

Renderização em navegador, screenshots, axe, Lighthouse, teclado em todos os
breakpoints, contraste claro/escuro, métricas LCP/INP/CLS de campo e funil real
de conversão ainda não foram executados. Portanto, SEO/UX/CRO permanece
`PARTIAL`, não `PASS`.
