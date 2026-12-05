/** "1-3, 5, 8-" -> zero-based page indexes, in order, within [0,total). */
export function parseRanges(s, total) {
    const out = [];
    for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
        const m = part.match(/^(\d*)\s*-\s*(\d*)$/);
        if (m) {
            const a = m[1] ? +m[1] : 1, b = m[2] ? +m[2] : total;
            for (let i = Math.max(1, a); i <= Math.min(total, b); i++)
                out.push(i - 1);
        }
        else if (/^\d+$/.test(part) && +part >= 1 && +part <= total)
            out.push(+part - 1);
        else
            throw new Error(part);
    }
    return out;
}
export async function loadPdfLib() {
    return import("pdf-lib");
}
export async function pdfjs() {
    const lib = await import("pdfjs-dist");
    lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    return lib;
}
export const pdfBlob = (bytes) => new Blob([bytes], { type: "application/pdf" });
