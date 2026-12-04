import type nunjucks from "nunjucks";
import { RateLimiter } from "./rate-limiter";
import { SmtpPool } from "./smtp-pool";
import { SENT_AT_COL, STATUS_COL } from "./sources";
import { buildMessage } from "./template";
import type {
  BlastLogEntry,
  DataSource,
  JobSelectionResult,
  SmtpConfig,
} from "./types";

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function formatTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function selectJobs(
  src: DataSource,
  emailCol: string,
  resend: boolean,
  limit = 0,
): JobSelectionResult {
  if (!src.headers.includes(emailCol)) {
    throw new Error(
      `Kolom '${emailCol}' tidak ditemukan. Kolom yang ada: ${src.headers.join(", ")}`,
    );
  }

  const jobs: number[] = [];
  const seen = new Set<string>();
  let skippedEmpty = 0;
  let skippedSent = 0;
  let skippedUnsubscribed = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < src.rows.length; i++) {
    const row = src.rows[i];
    const email = (row[emailCol] ?? "").trim().toLowerCase();
    const status = (row[STATUS_COL] ?? "").trim().toUpperCase();

    if (!email) {
      skippedEmpty++;
      continue;
    }
    if (status === "UNSUBSCRIBED") {
      skippedUnsubscribed++;
      continue;
    }
    if (status === "SENT" && !resend) {
      skippedSent++;
      continue;
    }
    if (!EMAIL_RE.test(email)) {
      src.mark(i, "INVALID_EMAIL");
      invalidCount++;
      continue;
    }
    if (seen.has(email)) {
      src.mark(i, "DUPLICATE");
      duplicateCount++;
      continue;
    }
    seen.add(email);
    jobs.push(i);
  }

  const finalJobs = limit > 0 ? jobs.slice(0, limit) : jobs;

  return {
    jobs: finalJobs,
    totalRows: src.rows.length,
    skippedEmpty,
    skippedSent,
    skippedUnsubscribed,
    invalidCount,
    duplicateCount,
  };
}

export function validateAllTemplates(
  src: DataSource,
  jobs: number[],
  subjectTpl: nunjucks.Template,
  bodyTpl: nunjucks.Template,
  cfg: SmtpConfig,
): void {
  for (const i of jobs) {
    try {
      buildMessage(src.rows[i], subjectTpl, bodyTpl, cfg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Template error di baris ${i + 2}: ${msg}`);
    }
  }
}

export interface RunBlastOptions {
  src: DataSource;
  jobs: number[];
  subjectTpl: nunjucks.Template;
  bodyTpl: nunjucks.Template;
  cfg: SmtpConfig;
  workers: number;
  rate: number;
  signal?: AbortSignal;
  onProgress?: (stats: {
    processed: number;
    ok: number;
    fail: number;
    ratePerSec: number;
    log?: BlastLogEntry;
  }) => void;
}

export async function runBlast(opts: RunBlastOptions): Promise<{
  ok: number;
  fail: number;
  cancelled: boolean;
}> {
  const { src, jobs, subjectTpl, bodyTpl, cfg, workers, rate, signal, onProgress } =
    opts;

  const pool = new SmtpPool(cfg, workers);
  const limiter = new RateLimiter(rate);
  const start = Date.now();
  let lastFlush = start;
  let flushChain = Promise.resolve();

  let cursor = 0;
  let processed = 0;
  let ok = 0;
  let fail = 0;

  const workerCount = Math.min(Math.max(1, workers), Math.max(1, jobs.length));

  const scheduleFlush = () => {
    flushChain = flushChain.then(() => src.flush()).catch(() => {});
  };

  async function worker(): Promise<void> {
    while (true) {
      if (signal?.aborted) return;
      const idx = cursor++;
      if (idx >= jobs.length) return;

      const rowIndex = jobs[idx];
      const email = (src.rows[rowIndex][cfg.emailCol] ?? "").trim();

      try {
        await limiter.wait(signal);
        if (signal?.aborted) return;

        const msg = buildMessage(src.rows[rowIndex], subjectTpl, bodyTpl, cfg);
        await pool.send(msg, signal);

        const ts = formatTimestamp();
        src.mark(rowIndex, "SENT", ts);
        ok++;
        processed++;

        const elapsed = Math.max((Date.now() - start) / 1000, 1e-6);
        onProgress?.({
          processed,
          ok,
          fail,
          ratePerSec: processed / elapsed,
          log: {
            timestamp: ts,
            rowNumber: rowIndex + 2,
            email,
            status: "SENT",
            message: "Terkirim",
          },
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        src.mark(rowIndex, `FAILED: ${errMsg.slice(0, 120)}`);
        fail++;
        processed++;

        const elapsed = Math.max((Date.now() - start) / 1000, 1e-6);
        onProgress?.({
          processed,
          ok,
          fail,
          ratePerSec: processed / elapsed,
          log: {
            timestamp: formatTimestamp(),
            rowNumber: rowIndex + 2,
            email,
            status: "FAILED",
            message: errMsg.slice(0, 160),
          },
        });
      }

      if (Date.now() - lastFlush > 10_000) {
        lastFlush = Date.now();
        scheduleFlush();
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    pool.closeAll();
    await flushChain;
    await src.flush();
  }

  return { ok, fail, cancelled: Boolean(signal?.aborted) };
}

export { SENT_AT_COL, STATUS_COL };
