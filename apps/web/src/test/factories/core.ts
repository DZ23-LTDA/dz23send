import { ProductModule, Role, type Prisma, type Team, type User } from "@prisma/client";
import { db } from "~/server/db";

let sequence = 1;

function nextValue() {
  const value = sequence;
  sequence += 1;
  return value;
}

export async function createUser(data?: Prisma.UserCreateInput): Promise<User> {
  const n = nextValue();
  return db.user.create({
    data: {
      email: `user-${n}@example.com`,
      isBetaUser: true,
      isWaitlisted: false,
      ...data,
    },
  });
}

export async function createTeam(data?: Prisma.TeamCreateInput): Promise<Team> {
  const n = nextValue();
  const team = await db.team.create({
    data: {
      name: `Team ${n}`,
      ...data,
    },
  });
  await db.teamModuleEntitlement.createMany({
    data: [
      { teamId: team.id, module: ProductModule.SEND, enabled: true },
      { teamId: team.id, module: ProductModule.FORWARD, enabled: true },
      { teamId: team.id, module: ProductModule.MAILBOX, enabled: true },
    ],
  });
  return team;
}

export async function attachUserToTeam(
  userId: number,
  teamId: number,
  role: Role = Role.ADMIN,
) {
  return db.teamUser.create({
    data: {
      userId,
      teamId,
      role,
    },
  });
}

export async function createTeamWithUser(role: Role = Role.ADMIN) {
  const user = await createUser();
  const team = await createTeam();
  const teamUser = await attachUserToTeam(user.id, team.id, role);

  return { user, team, teamUser };
}
