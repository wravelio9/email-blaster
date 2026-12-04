import type { SmtpConfig } from "./types";

export function env(name: string, defaultValue?: string): string | undefined {
  const v = process.env[name];
  return v !== undefined && v !== "" ? v : defaultValue;
}

export function loadSmtpConfig(overrides?: Partial<SmtpConfig>): SmtpConfig {
  const user = overrides?.user ?? env("SMTP_USER", "") ?? "";
  return {
    host: overrides?.host ?? env("SMTP_HOST", "smtp.gmail.com") ?? "smtp.gmail.com",
    port: overrides?.port ?? Number(env("SMTP_PORT", "587")),
    starttls:
      overrides?.starttls ??
      (env("SMTP_STARTTLS", "true") ?? "true").toLowerCase() === "true",
    user,
    password: overrides?.password ?? env("SMTP_PASS", "") ?? "",
    fromEmail: overrides?.fromEmail ?? env("FROM_EMAIL", user) ?? user,
    fromName: overrides?.fromName ?? env("FROM_NAME", "") ?? "",
    replyTo: overrides?.replyTo ?? env("REPLY_TO", "") ?? "",
    unsubscribeUrl: overrides?.unsubscribeUrl ?? env("UNSUBSCRIBE_URL", "") ?? "",
    emailCol: overrides?.emailCol ?? env("EMAIL_COLUMN", "email") ?? "email",
    msgsPerConn:
      overrides?.msgsPerConn ?? Number(env("MSGS_PER_CONNECTION", "90")),
  };
}

export function getPublicDefaults() {
  return {
    sheetId: env("SHEET_ID", "") ?? "",
    worksheet: env("WORKSHEET", "Sheet1") ?? "Sheet1",
    emailColumn: env("EMAIL_COLUMN", "email") ?? "email",
    subject: env("SUBJECT", "") ?? "",
    workers: Number(env("WORKERS", "5")),
    ratePerSec: Number(env("RATE_PER_SEC", "5")),
    smtpHost: env("SMTP_HOST", "smtp.gmail.com") ?? "smtp.gmail.com",
    smtpPort: Number(env("SMTP_PORT", "587")),
    fromEmail: env("FROM_EMAIL", env("SMTP_USER", "")) ?? "",
    fromName: env("FROM_NAME", "") ?? "",
    hasSmtpCredentials: Boolean(env("SMTP_USER") && env("SMTP_PASS")),
    hasGoogleCredentials: Boolean(env("GOOGLE_CREDENTIALS")),
  };
}
