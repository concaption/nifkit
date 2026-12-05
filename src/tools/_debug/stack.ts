// Stack trace parsers for Java, Python, Node.js, .NET and Go, plus language detection and a
// "likely cause" heuristic (first frame of your own code in the root exception).

export type Lang = "java" | "python" | "node" | "dotnet" | "go" | "unknown";
export type Frame = { raw: string; func: string; file?: string; line?: number; col?: number; lib: boolean; code?: string[]; note?: string };
export type Block = { label: string; type: string; message: string; frames: Frame[]; omitted?: number; extra?: string[] };
export type Trace = { lang: Lang; blocks: Block[]; preamble: string[] };

export function detect(text: string): Lang {
  if (/Traceback \(most recent call last\)|^\s*File "[^"]+", line \d+/m.test(text)) return "python";
  if (/^goroutine \d+ \[|^panic: /m.test(text)) return "go";
  if (/--- End of inner exception stack trace ---|^\s+at [\w.`<>[\]+]+\(.*\) in .+:line \d+|^\s*at [\w.`<>[\]+]+\((?:[\w.`<>[\]]+ \w+(?:, )?)*\)\s*$/m.test(text) || /^\s*System\.[\w.]+Exception/m.test(text)) return "dotnet";
  if (/^\s*at [\w$.<>/-]+\((?:[\w$-]+\.(?:java|kt|scala|groovy|clj)(?::\d+)?|Unknown Source|Native Method)\)/m.test(text)) return "java";
  if (/^\s*at (?:async )?(?:.+ \()?(?:file:\/\/|node:|\/|[A-Za-z]:\\|<anonymous>|webpack|https?:\/\/)?[^()]*:\d+:\d+\)?\s*$/m.test(text)) return "node";
  if (/^\s*at [\w$.<>]+\(/m.test(text)) return "java";
  return "unknown";
}

// ---- Java ------------------------------------------------------------------------------------------
const JAVA_LIB = /^(java\.|javax\.|jdk\.|sun\.|com\.sun\.|jakarta\.|kotlin\.|kotlinx\.|scala\.|groovy\.|org\.codehaus\.groovy\.|org\.springframework\.|org\.apache\.|org\.hibernate\.|io\.netty\.|reactor\.|io\.reactivex\.|rx\.|akka\.|com\.google\.|com\.fasterxml\.|ch\.qos\.|org\.slf4j\.|org\.junit\.|junit\.|org\.mockito\.|org\.eclipse\.|org\.glassfish\.|io\.undertow\.|okhttp3\.|retrofit2\.|io\.grpc\.|io\.micrometer\.|net\.bytebuddy\.|org\.gradle\.|com\.zaxxer\.|org\.postgresql\.|com\.mysql\.|oracle\.jdbc\.|feign\.|io\.vertx\.|io\.quarkus\.|io\.micronaut\.|org\.jboss\.|org\.aspectj\.|com\.intellij\.|worker\.org\.gradle\.|org\.testng\.|io\.opentelemetry\.|brave\.|org\.mybatis\.|software\.amazon\.|com\.amazonaws\.)|\$\$(?:Enhancer|FastClass|Lambda)|\$Proxy\d+|CGLIB|jdk\.internal|<generated>/;

export function isJavaLib(func: string, extra: string[] = []) {
  if (extra.some((p) => p && func.startsWith(p))) return false;
  return JAVA_LIB.test(func);
}

export function parseJava(text: string, own: string[] = []): Trace {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const preamble: string[] = [];
  let cur: Block | null = null;
  const headRe = /^\s*(?:(Caused by|Suppressed|Wrapped by): )?(?:Exception in thread "[^"]*" )?([\w$.]+(?:Exception|Error|Throwable|Failure|Fault|Exit|Death|Problem)[\w$]*|[a-z][\w$]*(?:\.[\w$]+)+)(?:: ?(.*))?$/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fm = /^\s*at ([\w$.<>/-]+?)\.([\w$<>-]+)\((.*?)\)\s*(?:~?\[.*\])?\s*$/.exec(line) || /^\s*at ([\w$.<>/-]+)\((.*?)\)$/.exec(line);
    if (fm && cur) {
      const full = fm.length === 4 ? `${fm[1]}.${fm[2]}` : fm[1];
      const loc = fm.length === 4 ? fm[3] : fm[2];
      const m = /^(?:[\w.-]+\/)*([^:]+?)(?::(\d+))?$/.exec(loc);
      cur.frames.push({ raw: line.trim(), func: full.replace(/^[\w.-]+\/\/?/, ""), file: m?.[1], line: m?.[2] ? Number(m[2]) : undefined, lib: isJavaLib(full.replace(/^[\w.-]+\/\/?/, ""), own), note: /Native Method|Unknown Source/.test(loc) ? loc : undefined });
      continue;
    }
    const more = /^\s*\.\.\. (\d+) (?:more|common frames omitted)/.exec(line);
    if (more && cur) {
      cur.omitted = Number(more[1]);
      continue;
    }
    const hm = headRe.exec(line);
    if (hm && (hm[1] || /Exception|Error|Throwable/.test(hm[2]) || !cur)) {
      const looksHeader = hm[1] || /[A-Z]/.test(hm[2].split(".").pop()?.[0] ?? "");
      if (looksHeader) {
        cur = { label: hm[1] ?? "", type: hm[2], message: hm[3] ?? "", frames: [] };
        blocks.push(cur);
        continue;
      }
    }
    if (cur && !cur.frames.length && line.trim()) cur.message += `\n${line}`;
    else if (!cur && line.trim()) preamble.push(line);
    else if (cur && line.trim()) (cur.extra ??= []).push(line);
  }
  return { lang: "java", blocks, preamble };
}

// ---- Python -----------------------------------------------------------------------------------------
const PY_LIB = /site-packages|dist-packages|[\\/]lib[\\/]python\d|[\\/]Lib[\\/]|<frozen |importlib|^<string>|[\\/]\.venv[\\/]|[\\/]venv[\\/]|[\\/]asyncio[\\/]|[\\/]concurrent[\\/]futures/;
export function parsePython(text: string): Trace {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const preamble: string[] = [];
  let cur: Block | null = null;
  let pendingLabel = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/^\s*[|+]\s?/, (m) => (m.includes("|") || m.includes("+") ? "" : m));
    if (/Traceback \(most recent call last\)/.test(line) || /Exception Group Traceback/.test(line)) {
      cur = { label: pendingLabel, type: "", message: "", frames: [] };
      blocks.push(cur);
      pendingLabel = "";
      continue;
    }
    if (/The above exception was the direct cause of the following exception/.test(line)) {
      pendingLabel = "cause";
      cur = null;
      continue;
    }
    if (/During handling of the above exception, another exception occurred/.test(line)) {
      pendingLabel = "context";
      cur = null;
      continue;
    }
    const fm = /^\s*File "([^"]+)", line (\d+)(?:, in (.+))?/.exec(line);
    if (fm && cur) {
      cur.frames.push({ raw: line.trim(), func: fm[3] ?? "<module>", file: fm[1], line: Number(fm[2]), lib: PY_LIB.test(fm[1]), code: [] });
      continue;
    }
    if (cur && cur.frames.length && !cur.type && /^\s{4,}\S/.test(lines[i])) {
      cur.frames[cur.frames.length - 1].code!.push(lines[i].replace(/^\s{4}/, ""));
      continue;
    }
    const em = /^([A-Za-z_][\w.]*(?:Error|Exception|Exit|Interrupt|Warning|Iteration|Group|[A-Z]\w*))(?:: (.*))?$/.exec(line.trim());
    if (cur && !cur.type && em && !/^\s/.test(line)) {
      cur.type = em[1];
      cur.message = em[2] ?? "";
      continue;
    }
    if (cur && cur.type && line.trim() && !/^\s*File /.test(line)) {
      cur.message += `\n${line}`;
      continue;
    }
    if (!cur && line.trim() && !blocks.length) preamble.push(line);
  }
  return { lang: "python", blocks, preamble };
}

// ---- Node.js / browser JS ----------------------------------------------------------------------------
const NODE_LIB = /node_modules|node:internal|^internal\/|\(internal\/|<anonymous>|^native|\bnode:[a-z_]+|webpack\/bootstrap|webpack-internal:\/\/\/\(webpack\)|regenerator-runtime|zone\.js|chunk-vendors|vendor[.-]/;
export function parseNode(text: string): Trace {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const preamble: string[] = [];
  let cur: Block | null = null;
  for (const line of lines) {
    const fm = /^\s*at (?:(async|new) )?(?:(.+?) \((.+)\)|(.+))\s*$/.exec(line);
    if (fm && cur) {
      const where = fm[3] ?? fm[4] ?? "";
      const lm = /^(.*?):(\d+):(\d+)$/.exec(where) ?? /^(.*?):(\d+)$/.exec(where);
      const func = `${fm[1] ? `${fm[1]} ` : ""}${fm[2] ?? "<anonymous>"}`;
      cur.frames.push({ raw: line.trim(), func, file: lm ? lm[1] : where, line: lm ? Number(lm[2]) : undefined, col: lm?.[3] ? Number(lm[3]) : undefined, lib: NODE_LIB.test(where) || /^(?:async )?(?:process\.|node:)/.test(func) });
      continue;
    }
    const more = /^\s*\.\.\. (\d+) (?:more|lines matching cause stack trace)/.exec(line);
    if (more && cur) {
      cur.omitted = Number(more[1]);
      continue;
    }
    const cause = /^\s*(?:\[cause\]: |Caused by: )?(?:Uncaught )?((?:[A-Z][\w$]*)?(?:Error|Exception|Rejection)|Error \[[A-Z_]+\]|AbortError|AggregateError)(?:: ?(.*))?$/.exec(line.replace(/^\s*\{?\s*/, ""));
    if (cause) {
      cur = { label: /\[cause\]|Caused by/.test(line) ? "cause" : "", type: cause[1], message: (cause[2] ?? "").replace(/\s*\{$/, ""), frames: [] };
      blocks.push(cur);
      continue;
    }
    if (cur && !cur.frames.length && line.trim()) cur.message += `\n${line}`;
    else if (!cur && line.trim()) preamble.push(line);
    else if (cur && line.trim() && !/^\s*[{}]\s*$/.test(line)) (cur.extra ??= []).push(line.trim());
  }
  return { lang: "node", blocks, preamble };
}

// ---- .NET -------------------------------------------------------------------------------------------
const NET_LIB = /^(System\.|Microsoft\.|MS\.Internal|Newtonsoft\.|Npgsql\.|Polly\.|Castle\.|Autofac\.|Azure\.|Grpc\.|NHibernate\.|Dapper\.|MediatR\.|Serilog\.|NUnit\.|Xunit\.|Moq\.|lambda_method|Swashbuckle\.|StackExchange\.|Amazon\.|Google\.|Hangfire\.|AutoMapper\.|FluentValidation\.|Pomelo\.|MySql\.|Oracle\.)/;
export function parseDotnet(text: string): Trace {
  const lines = text.split(/\r?\n/);
  const preamble: string[] = [];
  let headerLines: string[] = [];
  const segments: Frame[][] = [[]];
  let started = false;
  for (const line of lines) {
    const fm = /^\s*at (.+?)\((.*?)\)(?: in (.+?):line (\d+))?\s*$/.exec(line);
    if (fm) {
      started = true;
      const func = fm[1];
      segments[segments.length - 1].push({ raw: line.trim(), func: `${func}(${fm[2]})`, file: fm[3], line: fm[4] ? Number(fm[4]) : undefined, lib: NET_LIB.test(func) });
      continue;
    }
    if (/--- End of inner exception stack trace ---/.test(line)) {
      segments.push([]);
      continue;
    }
    if (/--- End of stack trace from previous location/.test(line)) {
      const s = segments[segments.length - 1];
      if (s.length) s[s.length - 1].note = "async boundary";
      continue;
    }
    if (!started) {
      if (line.trim()) headerLines.push(line);
    } else if (line.trim()) preamble.push(line);
  }
  const header = headerLines.join("\n");
  headerLines = [];
  const chain = header.split(/\s*--->\s*/).map((h) => {
    const m = /^\s*(?:Unhandled exception\. )?([\w.`]+(?:Exception|Error)[\w`]*|[\w.]+\.[\w]+)(?::\s*([\s\S]*))?$/.exec(h);
    return { type: m?.[1] ?? h.split(":")[0], message: (m?.[2] ?? "").trim() };
  });
  // frames: innermost first, then each outer level
  const blocks: Block[] = chain.map((c, i) => ({ label: i === 0 ? "" : "inner", type: c.type, message: c.message, frames: [] }));
  for (let s = 0; s < segments.length; s++) {
    const idx = chain.length - 1 - s;
    if (idx >= 0) blocks[idx].frames = segments[s];
    else if (blocks.length) blocks[0].frames.push(...segments[s]);
  }
  return { lang: "dotnet", blocks, preamble };
}

// ---- Go ----------------------------------------------------------------------------------------------
const GO_LIB = /^(runtime\.|runtime\/|net\/http\.|net\.|sync\.|reflect\.|testing\.|syscall\.|os\.|io\.|bufio\.|encoding\/|internal\/|crypto\/|database\/sql\.|google\.golang\.org\/|golang\.org\/x\/|github\.com\/gin-gonic\/|github\.com\/labstack\/|github\.com\/gorilla\/|github\.com\/go-chi\/|github\.com\/gofiber\/|github\.com\/valyala\/|go\.uber\.org\/|github\.com\/stretchr\/|created by runtime)/;
export function parseGo(text: string): Trace {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const preamble: string[] = [];
  let panicMsg = "";
  let cur: Block | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const pm = /^(panic|fatal error): (.*)$/.exec(line);
    if (pm) {
      panicMsg += (panicMsg ? "\n" : "") + line;
      continue;
    }
    const gm = /^goroutine (\d+) \[([^\]]+)\]:/.exec(line);
    if (gm) {
      cur = { label: blocks.length ? "goroutine" : "", type: `goroutine ${gm[1]}`, message: gm[2], frames: [] };
      blocks.push(cur);
      continue;
    }
    if (cur && line.trim() && !/^\s/.test(line) && lines[i + 1] && /^\s+\S+:\d+/.test(lines[i + 1])) {
      const loc = /^\s+(.+?):(\d+)(?: \+0x[0-9a-f]+)?/.exec(lines[i + 1])!;
      const func = line.replace(/^created by /, "created by ").replace(/\(0x[^)]*\)$|\(\.\.\.\)$|\([^)]*\)$/, "");
      cur.frames.push({ raw: `${line}\n${lines[i + 1]}`, func, file: loc[1], line: Number(loc[2]), lib: GO_LIB.test(func.replace(/^created by /, "")) || /\/go\/src\/|\/usr\/local\/go\/|\/pkg\/mod\/golang\.org/.test(loc[1]) });
      i++;
      continue;
    }
    if (!cur && line.trim()) preamble.push(line);
  }
  if (blocks.length) {
    const pm = /^(?:panic|fatal error): (.*)$/m.exec(panicMsg);
    blocks[0].type = panicMsg ? (panicMsg.startsWith("fatal") ? "fatal error" : "panic") : blocks[0].type;
    blocks[0].message = pm?.[1] ?? blocks[0].message;
  }
  return { lang: "go", blocks, preamble };
}

export function parseAny(text: string, lang: Lang = detect(text), own: string[] = []): Trace {
  switch (lang) {
    case "python":
      return parsePython(text);
    case "go":
      return parseGo(text);
    case "dotnet":
      return parseDotnet(text);
    case "node":
      return parseNode(text);
    case "java":
      return parseJava(text, own);
    default:
      return { lang: "unknown", blocks: [], preamble: text.split("\n") };
  }
}

/** The root-cause block and the first frame of your own code in it. */
export function likelyCause(tr: Trace): { block?: Block; frame?: Frame } {
  if (!tr.blocks.length) return {};
  let block: Block;
  if (tr.lang === "java") block = tr.blocks.filter((b) => b.label !== "Suppressed").pop()!;
  else if (tr.lang === "python") block = tr.blocks[tr.blocks.length - 1];
  else if (tr.lang === "dotnet") block = tr.blocks[tr.blocks.length - 1];
  else if (tr.lang === "node") block = tr.blocks.filter((b) => b.frames.length).pop() ?? tr.blocks[0];
  else block = tr.blocks[0];
  const pick = (b: Block) => (tr.lang === "python" ? [...b.frames].reverse() : b.frames).find((f) => !f.lib);
  let frame = pick(block);
  if (!frame) for (const b of [...tr.blocks].reverse()) if ((frame = pick(b))) break;
  return { block, frame: frame ?? block.frames[0] };
}

export const LANG_NAME: Record<Lang, string> = { java: "Java / JVM", python: "Python", node: "Node.js / JavaScript", dotnet: ".NET (C#)", go: "Go", unknown: "?" };
