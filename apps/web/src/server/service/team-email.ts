import { logger } from "~/server/logger/log";
import { sendMail } from "~/server/mailer";
import { toPlainHtml } from "~/server/utils/email-content";
import { TeamService } from "~/server/service/team-service";
import { env } from "~/env";

/**
 * Emails every member of a team through DZ23 SMTP. Failures are logged, never
 * thrown.
 */
export async function emailTeam(teamId: number, subject: string, text: string) {
  let teamUsers: Awaited<ReturnType<typeof TeamService.getTeamUsers>>;
  try {
    teamUsers = await TeamService.getTeamUsers(teamId);
  } catch (error) {
    logger.error(
      { err: error, teamId },
      "[TeamEmail]: Couldn't find the team's members",
    );
    return;
  }
  const recipients = teamUsers
    .map((teamUser) => teamUser.user?.email)
    .filter((email): email is string => Boolean(email));

  const results = await Promise.allSettled(
    recipients.map((to) =>
      sendMail(to, subject, text, toPlainHtml(text), env.FOUNDER_EMAIL),
    ),
  );
  results.forEach((result) => {
    if (result.status === "rejected") {
      logger.error(
        { err: result.reason, teamId },
        "[TeamEmail]: Team email failed",
      );
    }
  });
}
