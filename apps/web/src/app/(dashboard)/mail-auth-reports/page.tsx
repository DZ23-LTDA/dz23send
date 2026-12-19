"use client";

import { format } from "date-fns";
import { AlertCircle, RefreshCw } from "lucide-react";

import { Button } from "@usesend/ui/src/button";
import { Card } from "@usesend/ui/src/card";
import { H1 } from "@usesend/ui";
import Spinner from "@usesend/ui/src/spinner";
import { api } from "~/trpc/react";

function formatDate(value: Date | string) {
  return format(new Date(value), "dd/MM/yyyy");
}

export default function MailAuthReportsPage() {
  const reportsQuery = api.mailAuthReports.list.useQuery({ limit: 50 });
  const rolesQuery = api.mailAuthReports.roleStatus.useQuery({});

  return (
    <div className="space-y-8">
      <div>
        <H1>Reputação de e-mail</H1>
        <p className="mt-2 text-sm text-muted-foreground">
          Relatórios DMARC e TLS-RPT recebidos pelas caixas operacionais do seu
          tenant.
        </p>
      </div>

      {reportsQuery.isLoading ? (
        <div
          className="flex min-h-48 items-center justify-center"
          role="status"
          aria-busy="true"
        >
          <Spinner className="h-6 w-6" innerSvgClass="stroke-primary" />
          <span className="sr-only">Carregando relatórios…</span>
        </div>
      ) : reportsQuery.error ? (
        <Card className="flex flex-col items-start gap-4 p-6" role="alert">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle
              className="h-5 w-5 text-destructive"
              aria-hidden="true"
            />
            Não foi possível carregar os relatórios
          </div>
          <p className="text-sm text-muted-foreground">
            Verifique sua permissão e tente novamente. Nenhum dado de outro
            tenant é retornado.
          </p>
          <Button onClick={() => void reportsQuery.refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Tentar novamente
          </Button>
        </Card>
      ) : reportsQuery.data?.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <caption className="sr-only">
              Relatórios de autenticação recebidos
            </caption>
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Domínio</th>
                <th className="px-4 py-3 font-medium">Organização</th>
                <th className="px-4 py-3 font-medium">Período</th>
                <th className="px-4 py-3 text-right font-medium">Sucessos</th>
                <th className="px-4 py-3 text-right font-medium">Falhas</th>
              </tr>
            </thead>
            <tbody>
              {reportsQuery.data.map((report) => (
                <tr key={report.id} className="border-b last:border-0">
                  <td className="px-4 py-3 font-medium">{report.type}</td>
                  <td className="px-4 py-3">{report.domain.name}</td>
                  <td className="px-4 py-3">{report.organizationName}</td>
                  <td className="px-4 py-3">
                    {formatDate(report.periodStart)} –{" "}
                    {formatDate(report.periodEnd)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {report.successfulSessions}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {report.failedSessions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Card className="p-8 text-center">
          <h2 className="font-medium">Ainda não há relatórios</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Quando DMARC ou TLS-RPT forem entregues às caixas postmaster ou
            tlsrpt do seu domínio, os dados sanitizados aparecerão aqui.
          </p>
        </Card>
      )}

      <section aria-labelledby="role-monitoring-heading" className="space-y-4">
        <div>
          <h2 id="role-monitoring-heading" className="text-lg font-medium">
            Monitoramento das caixas operacionais
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Presença, habilitação e último recebimento das roles necessárias
            para relatórios e abuso.
          </p>
        </div>
        {rolesQuery.isLoading ? (
          <div
            className="flex min-h-24 items-center justify-center"
            role="status"
            aria-busy="true"
          >
            <Spinner className="h-5 w-5" innerSvgClass="stroke-primary" />
            <span className="sr-only">Carregando monitoramento…</span>
          </div>
        ) : rolesQuery.error ? (
          <Card className="p-6" role="alert">
            Não foi possível carregar o monitoramento das caixas.
          </Card>
        ) : rolesQuery.data?.length ? (
          <div className="grid gap-4 md:grid-cols-3">
            {rolesQuery.data.map((role) => (
              <Card
                key={`${role.domainId}-${role.role}`}
                className="space-y-2 p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-medium">
                    {role.role}@{role.domain}
                  </h3>
                  <span
                    className={
                      role.exists && role.enabled
                        ? "text-sm text-emerald-600"
                        : "text-sm text-destructive"
                    }
                  >
                    {role.exists
                      ? role.enabled
                        ? "Ativa"
                        : "Desativada"
                      : "Ausente"}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Último recebimento:{" "}
                  {role.lastReceivedAt
                    ? formatDate(role.lastReceivedAt)
                    : "nenhum"}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="p-6 text-sm text-muted-foreground">
            Nenhum domínio verificado disponível para monitoramento.
          </Card>
        )}
      </section>
    </div>
  );
}
