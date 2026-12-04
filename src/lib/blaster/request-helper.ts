import { env, loadSmtpConfig } from "./config";
import { selectJobs, validateAllTemplates } from "./runner";
import { CsvSource, SheetSource } from "./sources";
import { compileTemplate } from "./template";

export interface BlastRequestPayload {
  sourceType: "sheets" | "csv";
  sheetId?: string;
  worksheet?: string;
  csvText?: string;
  subject: string;
  templateHtml: string;
  emailColumn?: string;
  workers?: number;
  rate?: number;
  limit?: number;
  resend?: boolean;
}

export async function prepareBlastContext(payload: BlastRequestPayload) {
  if (!payload.subject?.trim()) {
    throw new Error("Subject wajib diisi.");
  }
  if (!payload.templateHtml?.trim()) {
    throw new Error("Template HTML wajib diisi.");
  }

  const cfg = loadSmtpConfig(
    payload.emailColumn?.trim()
      ? { emailCol: payload.emailColumn.trim() }
      : undefined,
  );

  const bodyTpl = compileTemplate(payload.templateHtml, true);
  const subjectTpl = compileTemplate(payload.subject, false);

  let src;
  if (payload.sourceType === "csv") {
    if (!payload.csvText?.trim()) {
      throw new Error("Konten CSV wajib diisi atau diupload.");
    }
    src = CsvSource.fromString(payload.csvText);
  } else {
    const sheetId = payload.sheetId?.trim() || env("SHEET_ID");
    const creds = env("GOOGLE_CREDENTIALS");
    if (!sheetId) {
      throw new Error("SHEET_ID belum diisi (di UI atau .env).");
    }
    if (!creds) {
      throw new Error("GOOGLE_CREDENTIALS belum diisi di .env.");
    }
    const worksheet =
      payload.worksheet !== undefined
        ? payload.worksheet.trim() || undefined
        : env("WORKSHEET");
    src = await SheetSource.create(sheetId, worksheet, creds);
  }

  const selection = selectJobs(
    src,
    cfg.emailCol,
    Boolean(payload.resend),
    Number(payload.limit ?? 0),
  );

  validateAllTemplates(src, selection.jobs, subjectTpl, bodyTpl, cfg);

  return { cfg, src, selection, subjectTpl, bodyTpl };
}
