/**
 * Rows as CSV text. A cell someone else typed (a name, a note) that starts like a formula gets a leading quote, so
 * opening the file in Excel or Sheets can't run it. Plain numbers stay numbers.
 */
export function toCsv(rows: (string | number)[][]) {
  const cell = (c: string | number) => {
    const s = String(c);
    const safe = typeof c === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.,]+%?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}
