import crypto from "node:crypto";
import he from "he";
import nunjucks from "nunjucks";
import type { ContactRow, RenderedMessage, SmtpConfig } from "./types";

export function createTemplateEnv(autoescape: boolean): nunjucks.Environment {
  return new nunjucks.Environment(null, {
    autoescape,
    throwOnUndefined: true,
  });
}

export function compileTemplate(
  source: string,
  autoescape: boolean,
): nunjucks.Template {
  const env = createTemplateEnv(autoescape);
  return nunjucks.compile(source, env);
}

export function htmlToText(input: string): string {
  let s = input.replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<br\s*\/?>|<\/p>|<\/div>|<\/tr>|<\/h[1-6]>/gi, "\n");
  s = s.replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)");
  s = s.replace(/<[^>]+>/g, "");
  s = he.decode(s);
  s = s
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join("\n");
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

function formatAddress(name: string, email: string): string {
  if (!name.trim()) return email;
  const safeName = name.replace(/"/g, '\\"');
  return `"${safeName}" <${email}>`;
}

function makeMessageId(fromEmail: string): string {
  const domain = fromEmail.includes("@")
    ? fromEmail.split("@").pop() || "localhost"
    : "localhost";
  const id = crypto.randomBytes(12).toString("hex");
  return `<${Date.now()}.${id}@${domain}>`;
}

export function buildMessage(
  row: ContactRow,
  subjectTpl: nunjucks.Template,
  bodyTpl: nunjucks.Template,
  cfg: SmtpConfig,
  toOverride?: string,
): RenderedMessage {
  const ctx: ContactRow = { ...row };
  if (ctx.email === undefined) {
    ctx.email = row[cfg.emailCol] ?? "";
  }

  const html = bodyTpl.render(ctx);
  const subject = subjectTpl.render(ctx);
  const to = (toOverride ?? row[cfg.emailCol] ?? "").trim();

  const headers: Record<string, string> = {};
  if (cfg.unsubscribeUrl) {
    const unsubTpl = compileTemplate(cfg.unsubscribeUrl, false);
    const unsub = unsubTpl.render(ctx);
    headers["List-Unsubscribe"] = `<${unsub}>`;
    if (unsub.startsWith("http")) {
      headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
    }
  }

  const msg: RenderedMessage = {
    from: formatAddress(cfg.fromName, cfg.fromEmail),
    to,
    subject,
    html,
    text: htmlToText(html),
    messageId: makeMessageId(cfg.fromEmail),
    ...(cfg.replyTo ? { replyTo: cfg.replyTo } : {}),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
  };

  return msg;
}
