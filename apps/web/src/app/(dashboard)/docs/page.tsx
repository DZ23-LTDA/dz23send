import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@usesend/ui/src/card";
import { H1 } from "@usesend/ui";

const guides = [
  {
    title: "Enviar por API",
    description: "Crie uma chave e envie e-mails transacionais pelo endpoint DZ23 Send.",
    href: "/dev-settings/api-keys",
  },
  {
    title: "Enviar por SMTP",
    description: "Configure SMTP autenticado para integrar aplicações e servidores.",
    href: "/dev-settings/smtp",
  },
  {
    title: "Receber e encaminhar",
    description: "Gerencie domínios, aliases e destinos do DZ23 Forward.",
    href: "/aliases",
  },
  {
    title: "Caixas de e-mail",
    description: "Leia mensagens, organize etiquetas e trabalhe com rascunhos no DZ23 Mailbox.",
    href: "/mailbox",
  },
];

export default function DocsPage() {
  return (
    <div className="space-y-6">
      <div>
        <H1>Documentação DZ23</H1>
        <p className="mt-2 text-sm text-muted-foreground">
          Guias rápidos para usar os módulos Send, Forward e Mailbox.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {guides.map((guide) => (
          <Link href={guide.href} key={guide.href}>
            <Card className="h-full transition-colors hover:bg-muted/50">
              <CardHeader>
                <CardTitle className="text-base">{guide.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {guide.description}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
