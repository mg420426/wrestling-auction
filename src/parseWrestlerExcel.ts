import * as XLSX from 'xlsx';

export async function parseWrestlerExcel(file: File) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer);

  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const data = XLSX.utils.sheet_to_json(sheet);

  return data.map((row: any) => ({
    weight: row.weight || '',
    seed: Number(row.seed) || 0,
    name: row.name || '',
    school: row.school || '',
  }));
}
