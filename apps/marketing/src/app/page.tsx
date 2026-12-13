import Image from "next/image";
import { SiteFooter } from "~/components/SiteFooter";
import { GitHubStarsButton } from "~/components/GitHubStarsButton";
import { Button } from "@usesend/ui/src/button";
import { TopNav } from "~/components/TopNav";
import { FeatureCard } from "~/components/FeatureCard";
import { FeatureCardPlain } from "~/components/FeatureCardPlain";
import { PricingCalculator } from "~/components/PricingCalculator";
import CodeExample from "~/components/CodeExample";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export default function Page() {
  return (
    <main className="min-h-screen  text-foreground bg-background">
      <TopNav />
      <Hero />
      <ProductModules />
      <Features />
      <CodeExample />
      <Pricing />
      <About />
      <SiteFooter />
    </main>
  );
}

// (Removed unused SectionHeading component)

function Hero() {
  return (
    <section>
      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-24">
        <h1 className="mt-6 text-center text-2xl sm:text-4xl font-semibold text-primary font-sans">
          Infraestrutura própria de e-mail para produtos e equipes
        </h1>
        <p className="mt-4 text-center text-base sm:text-lg  font-sans max-w-2xl mx-auto">
          Envie mensagens transacionais, encaminhe domínios e opere caixas de e-mail.{" "}
          <span className="text-primary font-normal">
            Escolha apenas os módulos de que precisa
          </span>{" "}
          com operação própria da DZ23.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button size="lg" className="px-6">
            <a href={APP_URL} target="_blank" rel="noopener noreferrer">
              Get started
            </a>
          </Button>

          <GitHubStarsButton />
        </div>

        <p className="mt-3 text-center text-xs text-muted-foreground">
          DZ23 Send • DZ23 Forward • DZ23 Mailbox • cobrança modular
        </p>

        <div className=" mt-32 mx-auto max-w-5xl">
          <div className="rounded-[18px] bg-primary/10 p-1 sm:p-1 ">
            <div className="rounded-2xl bg-primary/20 p-1 sm:p-1 ">
              <Image
                src="/hero-light.webp"
                alt="Painel DZ23"
                width={3456}
                height={1914}
                className="w-full h-auto rounded-xl block dark:hidden"
                sizes="(min-width: 1024px) 900px, 100vw"
                loading="eager"
                priority={false}
              />
              <Image
                src="/hero-dark.webp"
                alt="Painel DZ23"
                width={3456}
                height={1914}
                className="w-full h-auto rounded-xl hidden dark:block"
                sizes="(min-width: 1024px) 900px, 100vw"
                loading="eager"
                priority={false}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// TopNav moved to a dedicated client component in ~/components/TopNav

function ProductModules() {
  const modules = [
    ["DZ23 Send", "API REST e SMTP para envio transacional."],
    ["DZ23 Forward", "MX, aliases e encaminhamento com destinos verificados."],
    ["DZ23 Mailbox", "Webmail, IMAP e JMAP com busca e armazenamento próprio."],
  ];

  return (
    <section className="py-10 sm:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center tracking-wider text-muted-foreground">
          Uma plataforma, três módulos operados pela <span className="text-primary font-bold">DZ23</span>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {modules.map(([title, description]) => (
            <div key={title} className="rounded-xl border border-primary/30 p-5">
              <h3 className="font-medium text-primary">{title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Features() {
  // Top: 2 cards (with image area) — Analytics, Editor
  const top = [
    {
      key: "feature-analytics",
      title: "Analytics",
      content:
        "Track deliveries, opens, clicks, bounces and unsubscribes in real time with a simple, searchable log. Filter by domain, status, api key and export them. Track which campaigns perform best.",
      imageLightSrc: "/emails-search-light.webp",
      imageDarkSrc: "/emails-search-dark.webp",
    },
    {
      key: "feature-editor",
      title: "Marketing Email Editor",
      content:
        "Design beautiful campaigns without code using a visual, notion like WYSIWYG editor that works in major email clients. Reuse templates and brand styles, and personalize with variables.",
      imageLightSrc: "/editor-light.webp",
      imageDarkSrc: "/editor-dark.webp",
    },
  ];

  // Bottom: 3 cards (no images) — Contact Management, Suppression List, SMTP Relay Service
  const bottom = [
    {
      key: "feature-contacts",
      title: "Contact Management",
      content:
        "Manage contacts, lists, and consent in one place. Import and export easily, keep per-list subscription status. Contacts are automatically updated from bounces and complaints.",
    },
    {
      key: "feature-suppression",
      title: "Suppression List",
      content:
        "Prevent accidental sends. Automatically populated from bounces and complaints, and manage via import/export or API. Works with transactional and marketing emails.",
    },
    {
      key: "feature-smtp",
      title: "SMTP Relay",
      content:
        "Drop-in SMTP relay that works with any app or framework. Do not get vendor lock-in. Comes in handy with services like Supabase",
    },
  ];

  return (
    <section id="features" className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center">
          <div className="mb-2 text-sm uppercase tracking-wider text-primary">
            Features
          </div>
        </div>

        {/* Top row: 2 side-by-side cards with images */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {top.map((f) => (
            <FeatureCard
              key={f.key}
              title={f.title}
              content={f.content}
              imageLightSrc={f.imageLightSrc}
              imageDarkSrc={f.imageDarkSrc}
            />
          ))}
        </div>

        {/* Bottom row: 3 cards without images */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
          {bottom.map((f) => (
            <FeatureCardPlain key={f.key} title={f.title} content={f.content} />
          ))}
        </div>
      </div>
    </section>
  );
}

// CodeExample moved to a dedicated client component in ~/components/CodeExample

function Pricing() {
  const selfHostPerks = [
    "Operação própria em infraestrutura autorizada",
    "SMTP, MX e caixas sob controle da DZ23",
    "Domínios e módulos contratados separadamente",
    "Entitlements por produto e cobrança Stripe",
    "Onboarding com guias de DNS e SMTP",
  ];

  const cloudPerks = [
    "DZ23 Send, Forward e Mailbox em módulos",
    "Franquias e limites publicados por oferta",
    "Painel único para API, aliases e caixas",
    "Operação e suporte pela DZ23",
    "Contratação modular e cancelamento conforme contrato",
  ];

  return (
    <section id="pricing" className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center">
          <div className="mb-2 text-sm uppercase tracking-wider text-primary">
            PRICING
          </div>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl mx-auto">
            escolha os módulos que sua operação realmente precisa
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <PricingCard
            title="Self-host"
            price="$0"
            note="free forever"
            perks={selfHostPerks}
            cta="Self-hosting guide"
            href={process.env.NEXT_PUBLIC_DOCS_URL ?? "/docs"}
          />
          <PricingCard
            title="Cloud"
            price="$10"
            note="a month, then pay as you go"
            perks={cloudPerks}
            cta="Get started"
            href={APP_URL}
          />
        </div>

        <div className="mt-8">
          <PricingCalculator />
        </div>
      </div>
    </section>
  );
}

type PricingCardProps = {
  title: string;
  price: string;
  note: string;
  perks: string[];
  cta: string;
  href: string;
};

function PricingCard({
  title,
  price,
  note,
  perks,
  cta,
  href,
}: PricingCardProps) {
  return (
    <div className="rounded-[18px] bg-primary/20 p-1">
      <div className="h-full rounded-[14px] bg-primary/20 p-0.5 shadow-sm">
        <div className="bg-background rounded-xl h-full flex flex-col p-5">
          <h3 className=" font-medium">{title}</h3>
          <div className="mt-2 text-4xl text-primary">{price}</div>
          <div className="text-xs text-muted-foreground">{note}</div>
          <ul className="mt-4 space-y-2 text-sm mb-20">
            {perks.map((perk) => (
              <li key={perk} className="flex items-start gap-2">
                <CheckIcon className="w-4 h-4 mt-0.5 text-primary" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
          <div className="mt-auto pt-6">
            <Button className="">
              <a href={href} target="_blank" rel="noopener noreferrer">
                {cta}
              </a>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function About() {
  return (
    <section id="about" className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center">
          <div className="mb-2 text-sm uppercase tracking-wider text-primary">
            About
          </div>
        </div>

        <div className="mt-8 max-w-3xl mx-auto text-sm sm:text-base space-y-4">
          <p>
            A DZ23 opera a aplicação, o transporte SMTP, o encaminhamento e as
            caixas de e-mail com componentes próprios e de código aberto. Os
            módulos são independentes para que cada cliente contrate apenas o
            que precisa.
          </p>
          <p>
            O lançamento comercial depende da configuração de infraestrutura,
            preços e políticas de entrega definidos pela DZ23. Consulte a
            documentação para os limites e critérios de cada oferta.
          </p>
        </div>
      </div>
    </section>
  );
}

// FAQ section removed per request

// Footer moved to ~/components/SiteFooter

// Minimal inline icons (stroke-based, sleek)
function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
