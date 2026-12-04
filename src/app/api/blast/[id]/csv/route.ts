import { NextResponse } from "next/server";
import { getBlastJobCsv } from "@/lib/blaster/job-manager";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const csv = getBlastJobCsv(id);
  if (!csv) {
    return NextResponse.json(
      { error: "Hasil CSV tidak tersedia untuk job ini." },
      { status: 404 },
    );
  }
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="blast-${id.slice(0, 8)}.result.csv"`,
    },
  });
}
