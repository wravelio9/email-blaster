import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { google, type sheets_v4 } from "googleapis";
import type { ContactRow, DataSource } from "./types";

export const STATUS_COL = "status";
export const SENT_AT_COL = "sent_at";

export function rowColToA1(row1Based: number, col1Based: number): string {
  let col = col1Based;
  let letters = "";
  while (col > 0) {
    const rem = (col - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    col = Math.floor((col - 1) / 26);
  }
  return `${letters}${row1Based}`;
}

export class CsvSource implements DataSource {
  headers: string[];
  rows: ContactRow[];
  private readonly outputPath?: string;

  constructor(headers: string[], rows: ContactRow[], outputPath?: string) {
    this.headers = [...headers];
    for (const col of [STATUS_COL, SENT_AT_COL]) {
      if (!this.headers.includes(col)) {
        this.headers.push(col);
      }
    }
    this.rows = rows.map((r) => {
      const normalized: ContactRow = {};
      for (const h of this.headers) {
        normalized[h] = r[h] ?? "";
      }
      return normalized;
    });
    this.outputPath = outputPath;
  }

  static fromString(csvText: string, outputPath?: string): CsvSource {
    let parsedHeaders: string[] = [];
    const records = parse(csvText, {
      columns: (hdrs: string[]) => {
        parsedHeaders = hdrs.map((h) => h.trim());
        return parsedHeaders;
      },
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
    }) as ContactRow[];

    if (parsedHeaders.length === 0) {
      throw new Error("File CSV kosong atau tidak memiliki header.");
    }

    return new CsvSource(parsedHeaders, records, outputPath);
  }

  static async fromFile(filePath: string): Promise<CsvSource> {
    const text = await fs.readFile(filePath, "utf-8");
    const parsed = path.parse(filePath);
    const outPath = path.join(parsed.dir, `${parsed.name}.result.csv`);
    return CsvSource.fromString(text, outPath);
  }

  mark(index: number, status: string, sentAt = ""): void {
    const row = this.rows[index];
    if (!row) return;
    row[STATUS_COL] = status;
    row[SENT_AT_COL] = sentAt;
  }

  toCsvString(): string {
    return stringify(this.rows, {
      header: true,
      columns: this.headers,
    });
  }

  async flush(): Promise<void> {
    if (!this.outputPath) return;
    await fs.writeFile(this.outputPath, this.toCsvString(), "utf-8");
  }
}

interface PendingCell {
  row: number; // 1-based
  colName: string;
  value: string;
}

export class SheetSource implements DataSource {
  headers: string[];
  rows: ContactRow[];
  private readonly sheets: sheets_v4.Sheets;
  private readonly spreadsheetId: string;
  private readonly sheetTitle: string;
  private pending: PendingCell[] = [];

  private constructor(
    sheets: sheets_v4.Sheets,
    spreadsheetId: string,
    sheetTitle: string,
    headers: string[],
    rows: ContactRow[],
  ) {
    this.sheets = sheets;
    this.spreadsheetId = spreadsheetId;
    this.sheetTitle = sheetTitle;
    this.headers = headers;
    this.rows = rows;
  }

  static async create(
    sheetId: string,
    worksheet: string | undefined,
    credsPathOrJson: string,
  ): Promise<SheetSource> {
    const trimmed = credsPathOrJson.trim();
    const auth = trimmed.startsWith("{")
      ? new google.auth.GoogleAuth({
          credentials: JSON.parse(trimmed),
          scopes: ["https://www.googleapis.com/auth/spreadsheets"],
        })
      : new google.auth.GoogleAuth({
          keyFile: trimmed,
          scopes: ["https://www.googleapis.com/auth/spreadsheets"],
        });

    const sheets = google.sheets({ version: "v4", auth });

    const meta = await sheets.spreadsheets.get({
      spreadsheetId: sheetId,
      fields: "sheets.properties",
    });

    const allSheets = meta.data.sheets ?? [];
    if (allSheets.length === 0) {
      throw new Error("Spreadsheet tidak memiliki worksheet.");
    }

    const targetSheet = worksheet
      ? allSheets.find((s) => s.properties?.title === worksheet)
      : allSheets[0];

    if (!targetSheet?.properties?.title) {
      throw new Error(`Worksheet '${worksheet}' tidak ditemukan.`);
    }

    const sheetTitle = targetSheet.properties.title;
    const sheetNumericId = targetSheet.properties.sheetId ?? 0;
    const currentColCount =
      targetSheet.properties.gridProperties?.columnCount ?? 26;

    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `'${sheetTitle}'`,
    });

    const values = res.data.values ?? [];
    if (values.length === 0) {
      throw new Error("Sheet kosong.");
    }

    const headers = values[0].map((h) => String(h).trim());
    const rows: ContactRow[] = values.slice(1).map((r) => {
      const obj: ContactRow = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] !== undefined ? String(r[idx]) : "";
      });
      return obj;
    });

    let added = false;
    for (const col of [STATUS_COL, SENT_AT_COL]) {
      if (!headers.includes(col)) {
        headers.push(col);
        added = true;
      }
    }

    if (added) {
      if (currentColCount < headers.length) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: sheetId,
          requestBody: {
            requests: [
              {
                appendDimension: {
                  sheetId: sheetNumericId,
                  dimension: "COLUMNS",
                  length: headers.length - currentColCount,
                },
              },
            ],
          },
        });
      }

      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `'${sheetTitle}'!A1`,
        valueInputOption: "RAW",
        requestBody: { values: [headers] },
      });
    }

    return new SheetSource(sheets, sheetId, sheetTitle, headers, rows);
  }

  mark(index: number, status: string, sentAt = ""): void {
    const rowNum = index + 2; // +1 header, +1 for 1-based
    this.pending.push({ row: rowNum, colName: STATUS_COL, value: status });
    this.pending.push({ row: rowNum, colName: SENT_AT_COL, value: sentAt });
  }

  async flush(): Promise<void> {
    if (this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];

    const data = batch.map((item) => {
      const colIdx = this.headers.indexOf(item.colName) + 1;
      const a1 = rowColToA1(item.row, colIdx);
      return {
        range: `'${this.sheetTitle}'!${a1}`,
        values: [[item.value]],
      };
    });

    await this.sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data,
      },
    });
  }
}
