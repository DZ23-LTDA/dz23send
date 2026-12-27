import { Context } from "hono";
import { db } from "../db";
import { UnsendApiError } from "./api-error";
import { getTeamAndApiKey } from "../service/api-service";
import { logger } from "../logger/log";
import { ApiPermission } from "@prisma/client";
import {
  authenticateSmtpCredential,
  decodeSmtpCredentialToken,
} from "~/server/service/smtp-credential-service";

/**
 * Gets the team from the token. Also will check if the token is valid.
 */
export const getTeamFromToken = async (c: Context) => {
  const authHeader = c.req.header("Authorization");

  if (!authHeader) {
    throw new UnsendApiError({
      code: "UNAUTHORIZED",
      message: "No Authorization header provided",
    });
  }

  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];

  if (!token) {
    throw new UnsendApiError({
      code: "UNAUTHORIZED",
      message: "No Authorization header provided",
    });
  }

  return authenticateApiKey(token);
};

export async function authenticateApiKey(token: string) {
  const smtpToken = decodeSmtpCredentialToken(token);
  if (smtpToken) {
    const credential = await authenticateSmtpCredential(
      smtpToken.username,
      smtpToken.secret,
    );
    if (!credential) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: "Invalid API token",
      });
    }
    const team = await db.team.findUnique({
      where: { id: credential.teamId },
      select: {
        id: true,
        apiRateLimit: true,
        sesTenantId: true,
      },
    });
    if (!team) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: "Invalid API token",
      });
    }
    return {
      ...team,
      // SMTP credentials are not API keys and therefore do not create an
      // apiId row on Email; zero preserves the existing optional contract.
      apiKeyId: 0,
      apiKey: { domainId: null, permission: ApiPermission.SENDING },
    };
  }

  const teamAndApiKey = await getTeamAndApiKey(token);

  if (!teamAndApiKey) {
    throw new UnsendApiError({
      code: "FORBIDDEN",
      message: "Invalid API token",
    });
  }

  const { team, apiKey } = teamAndApiKey;

  if (!team) {
    throw new UnsendApiError({
      code: "FORBIDDEN",
      message: "Invalid API token",
    });
  }

  // No await so it won't block the request. Need to be moved to a queue in future
  db.apiKey
    .update({
      where: {
        id: apiKey.id,
      },
      data: {
        lastUsed: new Date(),
      },
    })
    .catch((err) =>
      logger.error({ err }, "Failed to update lastUsed on API key"),
    );

  return {
    ...team,
    apiKeyId: apiKey.id,
    apiKey: { domainId: apiKey.domainId, permission: apiKey.permission },
  };
}
