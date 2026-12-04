import { NextResponse } from "next/server";
import {
  prepareBlastContext,
  type BlastRequestPayload,
} from "@/lib/blaster/request-helper";
import { buildMessage } from "@/lib/blaster/template";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BlastRequestPayload;
    const { cfg, src, selection, subjectTpl, bodyTpl } =
      await prepareBlastContext(body);

    const sampleIndex = selection.jobs[0];
    const sample =
      sampleIndex !== undefined
        ? buildMessage(src.rows[sampleIndex], subjectTpl, bodyTpl, cfg)
        : null;

    return NextResponse.json({
      headers: src.headers,
      selection: {
        totalRows: selection.totalRows,
        eligibleCount: selection.jobs.length,
        skippedEmpty: selection.skippedEmpty,
        skippedSent: selection.skippedSent,
        skippedUnsubscribed: selection.skippedUnsubscribed,
        invalidCount: selection.invalidCount,
        duplicateCount: selection.duplicateCount,
      },
      preview: sample
        ? {
            rowNumber: sampleIndex + 2,
            to: sample.to,
            from: sample.from,
            subject: sample.subject,
            html: sample.html,
            text: sample.text,
          }
        : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
