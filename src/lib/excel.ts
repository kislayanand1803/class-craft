import * as XLSX from "xlsx";

export function downloadExcelTemplate(
  filename: string,
  sampleRows: Record<string, string | number>[],
) {
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Template");
  XLSX.writeFile(workbook, filename);
}

export async function parseExcelFile<T = Record<string, any>>(
  file: File,
): Promise<T[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json<T>(firstSheet, { defval: "" });
}
