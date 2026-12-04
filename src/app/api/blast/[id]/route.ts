import { NextResponse } from "next/server";
import { getBlastJob } from "@/lib/blaster/job-manager";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = getBlastJob(id);
  if (!job) {
    return NextResponse.json({ error: "Job tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json(job);
}
