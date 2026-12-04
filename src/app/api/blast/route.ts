import { NextResponse } from "next/server";
import { env } from "@/lib/blaster/config";
import { startBlastJob } from "@/lib/blaster/job-manager";
import {
  prepareBlastContext,
  type BlastRequestPayload,
} from "@/lib/blaster/request-helper";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BlastRequestPayload;
    const { cfg, src, selection, subjectTpl, bodyTpl } =
      await prepareBlastContext(body);

    const workers = Math.max(
      1,
      Number(body.workers ?? env("WORKERS", "5") ?? 5),
    );
    const rate = Math.max(
      0,
      Number(body.rate ?? env("RATE_PER_SEC", "5") ?? 5),
    );

    const snapshot = startBlastJob({
      sourceType: body.sourceType,
      src,
      jobs: selection.jobs,
      subjectTpl,
      bodyTpl,
      cfg,
      workers,
      rate,
    });

    return NextResponse.json(snapshot, { status: 202 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
