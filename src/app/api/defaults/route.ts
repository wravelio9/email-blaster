import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getPublicDefaults } from "@/lib/blaster/config";

export async function GET() {
  const defaults = getPublicDefaults();
  let defaultTemplate = "";
  let sampleCsv = "";

  try {
    defaultTemplate = await fs.readFile(
      path.join(process.cwd(), "template.html"),
      "utf-8",
    );
  } catch {
    // optional
  }

  try {
    sampleCsv = await fs.readFile(
      path.join(process.cwd(), "contoh_kontak.csv"),
      "utf-8",
    );
  } catch {
    // optional
  }

  return NextResponse.json({
    ...defaults,
    defaultTemplate,
    sampleCsv,
  });
}
