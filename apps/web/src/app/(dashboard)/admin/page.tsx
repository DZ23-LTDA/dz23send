"use client";

import AddSesConfiguration from "./add-ses-configuration";
import SesConfigurations from "./ses-configurations";
import { api } from "~/trpc/react";

export default function AdminSesPage() {
  const controlsQuery = api.admin.legacySesControlsAvailable.useQuery();

  if (controlsQuery.isLoading) {
    return (
      <div className="text-sm text-muted-foreground">Carregando controles…</div>
    );
  }

  if (controlsQuery.data === false) {
    return (
      <div className="space-y-3 rounded-lg border border-dashed p-6">
        <h2 className="text-xl font-semibold">Envio SMTP próprio ativo</h2>
        <p className="text-sm text-muted-foreground">
          O ambiente usa a infraestrutura SMTP operada pela DZ23. Os controles
          legados do SES ficam indisponíveis para evitar configuração enganosa
          ou dependência de um relay externo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">SES Configurations</h2>
        <AddSesConfiguration />
      </div>
      <SesConfigurations />
    </div>
  );
}
