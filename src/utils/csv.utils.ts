// Fungsi sederhana untuk parsing CSV ke JSON
export function csvToJson(csv: string): any[] {
    const lines = csv.split(/\r?\n/).filter(line => line.trim() !== '');
    if (lines.length === 0) return [];
    const headers = lines[0].split(',').map(h => h.trim());
    return lines.slice(1).map(line => {
        const values = line.split(',');
        const obj: any = {};
        headers.forEach((header, idx) => {
            obj[header] = (values[idx] || '').trim();
        });
        return obj;
    });
}
