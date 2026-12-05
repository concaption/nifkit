"use client";
// Probe and extract subtitle streams with the shared ffmpeg.wasm instance (input mounted read-only).
import { getFfmpeg, type Status } from "../_media/ffmpeg";

let job = 0;

async function withInput<T>(file: File, onStatus: ((s: Status) => void) | undefined, fn: (ff: Awaited<ReturnType<typeof getFfmpeg>>, path: string, logs: string[]) => Promise<T>) {
  const ff = await getFfmpeg(onStatus);
  const dir = `/subs${++job}`;
  const name = "input" + (/\.[a-z0-9]+$/i.exec(file.name)?.[0] ?? ".mkv");
  const logs: string[] = [];
  const onLog = ({ message }: { message: string }) => logs.push(message);
  ff.on("log", onLog);
  await ff.createDir(dir);
  await ff.mount("WORKERFS" as never, { blobs: [{ name, data: file }] } as never, dir);
  try {
    return await fn(ff, `${dir}/${name}`, logs);
  } finally {
    ff.off("log", onLog);
    await ff.unmount(dir).catch(() => undefined);
    await ff.deleteDir(dir).catch(() => undefined);
  }
}

/** The text ffmpeg prints about the file's streams. */
export function probe(file: File, onStatus?: (s: Status) => void) {
  return withInput(file, onStatus, async (ff, path, logs) => {
    await ff.exec(["-hide_banner", "-i", path]); // exits non-zero (no output given), which is expected
    return logs.join("\n");
  });
}

/** Run one ffmpeg command that writes several outputs, and read them back. */
export function extract(file: File, outputs: { args: string[]; name: string }[], onProgress?: (f: number) => void, duration?: number, onStatus?: (s: Status) => void) {
  return withInput(file, onStatus, async (ff, path, logs) => {
    const cb = ({ message }: { message: string }) => {
      const m = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
      if (m && duration) onProgress?.(Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / duration));
    };
    ff.on("log", cb);
    try {
      const args = ["-hide_banner", "-nostdin", "-y", "-i", path];
      outputs.forEach((o, i) => args.push(...o.args, `/sub_out_${i}_${o.name.replace(/[^\w.-]/g, "_")}`));
      const code = await ff.exec(args);
      const res: { name: string; data: Uint8Array }[] = [];
      for (let i = 0; i < outputs.length; i++) {
        const p = `/sub_out_${i}_${outputs[i].name.replace(/[^\w.-]/g, "_")}`;
        try {
          res.push({ name: outputs[i].name, data: (await ff.readFile(p)) as Uint8Array });
          await ff.deleteFile(p).catch(() => undefined);
        } catch {
          /* this output failed */
        }
      }
      if (!res.length) throw new Error(code ? logs.slice(-3).join(" ").slice(0, 300) : "no output");
      return res;
    } finally {
      ff.off("log", cb);
    }
  });
}
