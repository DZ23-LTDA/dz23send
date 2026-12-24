# Requisito de revisão jurídica — DZ23SEND

## Regra de publicação

Textos legais do produto — incluindo Política de Privacidade, Termos de Uso,
contrato SaaS/DPA, política de retenção e exclusão, política de uso aceitável,
avisos de cookies e textos de consentimento — podem ser preparados como
rascunhos técnicos pelo time de produto. Eles **não** podem ser apresentados
como parecer, certificação, atestado de conformidade ou documento jurídico
final sem revisão e aprovação expressa de advogado brasileiro habilitado.

## Escopo mínimo da revisão

O advogado deve revisar, conforme aplicabilidade ao modelo comercial e aos
fluxos reais do DZ23SEND:

- tratamento de dados pessoais, papéis de controlador/operador, bases legais,
  direitos do titular, retenção, eliminação, incidentes e suboperadores sob a
  LGPD;
- registros, guarda, privacidade e responsabilidades relacionadas ao uso da
  internet sob o Marco Civil da Internet;
- oferta, publicidade, contratação, cancelamento, suporte, limitações e
  informações ao consumidor sob o Código de Defesa do Consumidor;
- transferência internacional, região de hospedagem, propriedade intelectual,
  confidencialidade, níveis de serviço, responsabilidade e foro;
- tratamento específico de e-mail, encaminhamento, caixas postais, conteúdo
  não confiável, solicitações de autoridades e legal hold;
- coerência entre os textos publicados, a implementação, os logs, a matriz de
  dados e os contratos comerciais.

## Evidência obrigatória antes de publicar

Cada documento deve possuir um registro de revisão contendo, no mínimo:

| Campo | Obrigatório |
|---|---|
| Documento e versão/hash | Sim |
| Escopo e jurisdição | Sim |
| Nome do revisor e inscrição profissional | Sim |
| Data da revisão | Sim |
| Parecer: aprovado, aprovado com ressalvas ou rejeitado | Sim |
| Pendências e responsável | Sim |
| Data de revalidação | Sim |

Até esse registro existir, o estado é `DRAFT / BLOCKED_BY_OWNER_DECISION` e a
interface deve usar linguagem de implantação ou revisão pendente, nunca uma
afirmação de conformidade jurídica.

## Limite de atuação do agente

O agente pode organizar requisitos, apontar riscos, redigir rascunhos,
relacionar controles técnicos e preparar perguntas para o advogado. O agente
não substitui advogado, não presta consultoria jurídica definitiva e não pode
assinar, atestar ou certificar validade legal.

## Fontes oficiais de referência

- [Lei nº 13.709/2018 — LGPD (Planalto)](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)
- [Lei nº 12.965/2014 — Marco Civil da Internet (Planalto)](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm)
- [Lei nº 8.078/1990 — Código de Defesa do Consumidor (Planalto)](https://planalto.gov.br/ccivil_03/leis/l8078compilado.htm)

Essas referências não substituem a análise do caso concreto, de alterações
legislativas/regulatórias ou da documentação contratual pelo advogado.
