import { NextResponse } from "next/server";
import { cancelBlastJob } from "@/lib/blaster/job-manager";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = cancelBlastJob(id);
  if (!job) {
    return NextResponse.json({ error: "Job tidak ditemukan." }, { status: 404 });
  }
  return NextResponse.json(job);
}
