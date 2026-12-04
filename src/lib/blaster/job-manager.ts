import crypto from "node:crypto";
import type nunjucks from "nunjucks";
import { runBlast } from "./runner";
import { CsvSource } from "./sources";
import type {
  BlastJobSnapshot,
  BlastLogEntry,
  DataSource,
  SmtpConfig,
} from "./types";

interface ActiveJobRecord {
  snapshot: BlastJobSnapshot;
  controller: AbortController;
  csvSource?: CsvSource;
}

const MAX_LOGS = 200;

// Keep job store across Next.js hot reloads in dev mode
const globalForJobs = globalThis as unknown as {
  __blastJobs?: Map<string, ActiveJobRecord>;
};

const jobsMap = globalForJobs.__blastJobs ?? new Map<string, ActiveJobRecord>();
globalForJobs.__blastJobs = jobsMap;

export interface StartJobParams {
  sourceType: "sheets" | "csv";
  src: DataSource;
  jobs: number[];
  subjectTpl: nunjucks.Template;
  bodyTpl: nunjucks.Template;
  cfg: SmtpConfig;
  workers: number;
  rate: number;
}

export function startBlastJob(params: StartJobParams): BlastJobSnapshot {
  const id = crypto.randomUUID();
  const controller = new AbortController();
  const isCsv = params.src instanceof CsvSource;

  const snapshot: BlastJobSnapshot = {
    id,
    status: "running",
    sourceType: params.sourceType,
    totalRows: params.src.rows.length,
    totalJobs: params.jobs.length,
    processed: 0,
    ok: 0,
    fail: 0,
    ratePerSec: 0,
    startedAt: new Date().toISOString(),
    hasCsvResult: isCsv,
    logs: [],
  };

  const record: ActiveJobRecord = {
    snapshot,
    controller,
    csvSource: isCsv ? (params.src as CsvSource) : undefined,
  };
  jobsMap.set(id, record);

  const pushLog = (entry: BlastLogEntry) => {
    snapshot.logs.push(entry);
    if (snapshot.logs.length > MAX_LOGS) {
      snapshot.logs.shift();
    }
  };

  void runBlast({
    src: params.src,
    jobs: params.jobs,
    subjectTpl: params.subjectTpl,
    bodyTpl: params.bodyTpl,
    cfg: params.cfg,
    workers: params.workers,
    rate: params.rate,
    signal: controller.signal,
    onProgress: ({ processed, ok, fail, ratePerSec, log }) => {
      snapshot.processed = processed;
      snapshot.ok = ok;
      snapshot.fail = fail;
      snapshot.ratePerSec = Number(ratePerSec.toFixed(1));
      if (log) pushLog(log);
    },
  })
    .then(({ cancelled }) => {
      snapshot.status = cancelled ? "cancelled" : "completed";
      snapshot.finishedAt = new Date().toISOString();
    })
    .catch((err) => {
      snapshot.status = "failed";
      snapshot.error = err instanceof Error ? err.message : String(err);
      snapshot.finishedAt = new Date().toISOString();
    });

  return snapshot;
}

export function getBlastJob(id: string): BlastJobSnapshot | undefined {
  return jobsMap.get(id)?.snapshot;
}

export function cancelBlastJob(id: string): BlastJobSnapshot | undefined {
  const record = jobsMap.get(id);
  if (!record) return undefined;
  if (record.snapshot.status === "running") {
    record.controller.abort();
  }
  return record.snapshot;
}

export function getBlastJobCsv(id: string): string | undefined {
  const record = jobsMap.get(id);
  return record?.csvSource?.toCsvString();
}
