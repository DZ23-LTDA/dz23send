"use client";

import { createContext, useContext } from "react";
import { useState } from "react";
import { api } from "~/trpc/react";
import type { TeamRole } from "~/server/team-roles";

// Define the Team type based on the Prisma schema
type Team = {
  id: number;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  plan: "FREE" | "BASIC";
  isActive: boolean;
  isBlocked: boolean;
  freePlanAllowed: boolean;
  sendingPausedAt?: Date | string | null;
  stripeCustomerId?: string | null;
  billingEmail?: string | null;
  role?: TeamRole | null;
  selected?: boolean;
};

interface TeamContextType {
  currentTeam: Team | null;
  activeTeamId: number | null;
  teams: Team[];
  isLoading: boolean;
  currentRole: TeamRole;
  currentIsAdmin: boolean;
}

const TeamContext = createContext<TeamContextType | undefined>(undefined);

export function getCurrentTeam(teams: Team[] | undefined) {
  return teams?.find((team) => team.selected) ?? null;
}

export function TeamProvider({ children }: { children: React.ReactNode }) {
  const { data: teams, status } = api.team.getTeams.useQuery();

  const currentTeam = getCurrentTeam(teams);

  const value = {
    currentTeam,
    activeTeamId: currentTeam?.id ?? null,
    teams: teams || [],
    isLoading: status === "pending",
    currentRole: currentTeam?.role ?? "MEMBER",
    currentIsAdmin:
      currentTeam?.role === "ADMIN" || currentTeam?.role === "OWNER",
  };

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function TeamPicker({ teams }: { teams: Team[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pendingTeamId, setPendingTeamId] = useState<number | null>(null);

  async function selectTeam(teamId: number) {
    setPendingTeamId(teamId);
    setError(null);
    try {
      const response = await fetch("/api/team/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teamId }),
      });
      if (!response.ok) throw new Error("TEAM_SELECTION_FAILED");
      window.location.reload();
    } catch {
      setError("Não foi possível selecionar este tenant. Tente novamente.");
      setPendingTeamId(null);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section
        className="w-full max-w-lg space-y-5"
        aria-labelledby="team-picker-title"
      >
        <div>
          <h1 id="team-picker-title" className="text-2xl font-semibold">
            Escolha o workspace
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Selecione o tenant que você deseja administrar nesta sessão.
          </p>
        </div>
        <div className="grid gap-3">
          {teams.map((team) => (
            <button
              key={team.id}
              type="button"
              className="rounded-md border p-4 text-left transition hover:bg-muted disabled:opacity-60"
              disabled={pendingTeamId !== null}
              onClick={() => void selectTeam(team.id)}
            >
              <span className="block font-medium">{team.name}</span>
              <span className="text-sm text-muted-foreground">
                {team.role ?? "MEMBER"}
              </span>
            </button>
          ))}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </section>
    </main>
  );
}

export function useTeam() {
  const context = useContext(TeamContext);
  if (context === undefined) {
    throw new Error("useTeam must be used within a TeamProvider");
  }
  return context;
}
