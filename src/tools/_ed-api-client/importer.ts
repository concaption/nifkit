// One entry point for imports: detects cURL, Postman collection / environment, OpenAPI / Swagger (JSON or YAML) and HAR.
import { parseCurl } from "./curl";
import { importHar, importOpenApi, isHar, isOpenApi } from "./openapi";
import { importCollection, importEnv, isPostmanCollection, isPostmanEnv } from "./postman";
import type { Collection, Env, Request } from "./types";

export type Imported =
  | { kind: "collection"; col: Collection; format: "postman" | "openapi" | "har" }
  | { kind: "env"; env: Env }
  | { kind: "request"; req: Request; warnings: string[] };

export async function importText(text: string, fileName = ""): Promise<Imported> {
  const s = text.replace(/^\uFEFF/, "").trim();
  if (!s) throw new Error("empty");
  if (/^curl(\.exe)?\s/i.test(s)) {
    const r = parseCurl(s);
    return { kind: "request", req: r.req, warnings: r.warnings };
  }
  let j: unknown;
  try {
    j = JSON.parse(s);
  } catch {
    const yaml = await import("js-yaml");
    try {
      j = yaml.load(s);
    } catch {
      throw new Error("unknown");
    }
  }
  if (isPostmanCollection(j)) return { kind: "collection", col: importCollection(j), format: "postman" };
  if (isOpenApi(j)) return { kind: "collection", col: importOpenApi(j), format: "openapi" };
  if (isHar(j)) return { kind: "collection", col: importHar(j, fileName.replace(/\.[^.]+$/, "")), format: "har" };
  if (isPostmanEnv(j)) return { kind: "env", env: importEnv(j) };
  throw new Error("unknown");
}
