import { EmailRenderer } from "@usesend/email-editor/src/renderer";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "~/server/http/read-limited-json";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const data = await readLimitedJson(req, 5 * 1024 * 1024);
    type EmailContent = ConstructorParameters<typeof EmailRenderer>[0];
    const renderer = new EmailRenderer(data as EmailContent);
    const time = Date.now();
    const html = await renderer.render({
      shouldReplaceVariableValues: true,
      linkValues: {
        "{{usesend_unsubscribe_url}}": `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/unsubscribe`,
        "{{unsend_unsubscribe_url}}": `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/unsubscribe`,
      },
    });
    console.log(`Time taken: ${Date.now() - time}ms`);
    return new Response(JSON.stringify({ data: html }), {
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  } catch (e) {
    console.error(e);
    return new Response(
      JSON.stringify({ data: "Error in converting to html" }),
      {
        status: e instanceof RequestBodyTooLargeError ? 413 : 200,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        },
      },
    );
  }
}

export function OPTIONS() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
