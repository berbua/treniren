// CSV reading shared by the imports (training plans, routines): pasted text or a file, e.g. from Claude or a spreadsheet.

/** Splits CSV text into rows of fields; handles quoted fields with commas, quotes ("") and line breaks. */
export const parseCsv = (text: string, delimiter: string): string[][] => {
  const rows: string[][] = []
  let fields: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') {
        inQuotes = false
      } else {
        field += char
      }
    } else if (char === '"') {
      inQuotes = true
    } else if (char === delimiter) {
      fields.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      fields.push(field)
      rows.push(fields)
      fields = []
      field = ''
    } else {
      field += char
    }
  }
  fields.push(field)
  rows.push(fields)
  return rows.filter(row => row.some(f => f.trim() !== ''))
}

/**
 * Rows of pasted or uploaded CSV, header first; [] when there's nothing. Ignores a BOM and code fences (```csv … ```)
 * around it, and reads semicolons when the header uses them (spreadsheets with a comma decimal separator).
 */
export const readCsv = (input: string): string[][] => {
  const text = input.replace(/^\uFEFF/, '').replace(/^\s*```[a-z]*\s*$/gim, '').trim()
  if (!text) return []
  const firstLine = text.split('\n', 1)[0]
  return parseCsv(text, firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',')
}
