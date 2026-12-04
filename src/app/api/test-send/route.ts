import { NextResponse } from "next/server";
import {
  prepareBlastContext,
  type BlastRequestPayload,
} from "@/lib/blaster/request-helper";
import { SmtpPool } from "@/lib/blaster/smtp-pool";
import { buildMessage } from "@/lib/blaster/template";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as BlastRequestPayload & { testTo?: string };
    const testTo = body.testTo?.trim();
    if (!testTo) {
      return NextResponse.json(
        { error: "Alamat email tujuan tes (testTo) wajib diisi." },
        { status: 400 },
      );
    }

    const { cfg, src, selection, subjectTpl, bodyTpl } =
      await prepareBlastContext(body);

    if (selection.jobs.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada baris yang memenuhi syarat untuk dijadikan contoh." },
        { status: 400 },
      );
    }

    const msg = buildMessage(
      src.rows[selection.jobs[0]],
      subjectTpl,
      bodyTpl,
      cfg,
      testTo,
    );

    const pool = new SmtpPool(cfg, 1);
    try {
      await pool.send(msg);
    } finally {
      pool.closeAll();
    }

    return NextResponse.json({
      ok: true,
      message: `Email tes terkirim ke ${testTo}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
