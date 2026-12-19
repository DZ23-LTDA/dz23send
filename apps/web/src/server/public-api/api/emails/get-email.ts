import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { db } from "~/server/db";
import { EmailStatus } from "@prisma/client";
import { UnsendApiError } from "../../api-error";

const publicEmailEventDataSchema = z.object({
  transport: z.enum(["smtp", "ses"]).optional(),
  bounceType: z.string().optional(),
  bounceSubType: z.string().optional(),
  diagnosticCode: z.string().optional(),
  feedbackType: z.string().optional(),
  userAgent: z.string().optional(),
  ipAddress: z.string().optional(),
  link: z.string().optional(),
  delayType: z.string().optional(),
  expirationTime: z.string().optional(),
  templateName: z.string().optional(),
});

const publicEmailEventSchema = z.object({
  emailId: z.string(),
  status: z.nativeEnum(EmailStatus),
  createdAt: z.string(),
  data: publicEmailEventDataSchema.optional(),
});

function stringValue(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function serializePublicEmailEventData(
  status: EmailStatus,
  value: unknown,
) {
  const data = objectValue(value);
  const nested = objectValue(
    status === EmailStatus.BOUNCED
      ? data.bounce
      : status === EmailStatus.COMPLAINED
        ? data.complaint
        : status === EmailStatus.OPENED
          ? data.open
          : status === EmailStatus.CLICKED
            ? data.click
            : status === EmailStatus.DELIVERY_DELAYED
              ? data.deliveryDelay
              : status === EmailStatus.RENDERING_FAILURE
                ? data.renderingFailure
                : undefined,
  );
  const source = { ...data, ...nested };
  const result = {
    ...(status === EmailStatus.BOUNCED && {
      bounceType: stringValue(source.bounceType),
      bounceSubType: stringValue(source.bounceSubType),
      diagnosticCode: stringValue(source.diagnosticCode),
    }),
    ...(status === EmailStatus.COMPLAINED && {
      feedbackType: stringValue(source.feedbackType),
      userAgent: stringValue(source.userAgent),
    }),
    ...((status === EmailStatus.OPENED || status === EmailStatus.CLICKED) && {
      ipAddress: stringValue(source.ipAddress),
      userAgent: stringValue(source.userAgent),
      ...(status === EmailStatus.CLICKED && {
        link: stringValue(source.link),
      }),
    }),
    ...(status === EmailStatus.DELIVERY_DELAYED && {
      delayType: stringValue(source.delayType),
      expirationTime: stringValue(source.expirationTime),
    }),
    ...(status === EmailStatus.RENDERING_FAILURE && {
      templateName: stringValue(source.templateName),
    }),
    ...(status === EmailStatus.SENT && {
      transport:
        source.transport === "smtp" || source.transport === "ses"
          ? source.transport
          : undefined,
    }),
  };
  return Object.fromEntries(
    Object.entries(result).filter(([, item]) => item !== undefined),
  );
}

const route = createRoute({
  method: "get",
  path: "/v1/emails/{emailId}",
  request: {
    params: z.object({
      emailId: z
        .string()
        .min(3)
        .openapi({
          param: {
            name: "emailId",
            in: "path",
          },
          example: "cuiwqdj74rygf74",
        }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.string(),
            teamId: z.number(),
            to: z.string().or(z.array(z.string())),
            replyTo: z.string().or(z.array(z.string())).optional(),
            cc: z.string().or(z.array(z.string())).optional(),
            bcc: z.string().or(z.array(z.string())).optional(),
            from: z.string(),
            subject: z.string(),
            html: z.string().nullable(),
            text: z.string().nullable(),
            createdAt: z.string(),
            updatedAt: z.string(),
            emailEvents: z.array(publicEmailEventSchema),
          }),
        },
      },
      description: "Retrieve the email",
    },
  },
});

function send(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const team = c.var.team;
    const emailId = c.req.param("emailId");

    const email = await db.email.findUnique({
      where: {
        id: emailId,
        teamId: team.id,
        domainId: team.apiKey.domainId ?? undefined,
      },
      select: {
        id: true,
        teamId: true,
        to: true,
        from: true,
        subject: true,
        html: true,
        text: true,
        createdAt: true,
        updatedAt: true,
        emailEvents: {
          select: {
            emailId: true,
            status: true,
            createdAt: true,
            data: true,
          },
        },
      },
    });

    if (!email) {
      throw new UnsendApiError({
        code: "NOT_FOUND",
        message: "Email not found",
      });
    }

    return c.json({
      id: email.id,
      teamId: email.teamId,
      to: email.to,
      from: email.from,
      subject: email.subject,
      html: email.html,
      text: email.text,
      createdAt: email.createdAt.toISOString(),
      updatedAt: email.updatedAt.toISOString(),
      emailEvents: email.emailEvents.map((event) => ({
        emailId: event.emailId,
        status: event.status,
        createdAt: event.createdAt.toISOString(),
        data: serializePublicEmailEventData(event.status, event.data),
      })),
    });
  });
}

export default send;
