// Python in the browser: Pyodide 0.28.3 (CPython 3.13 on WASM) loaded from jsDelivr inside a Blob Web
// Worker, so a runaway loop never freezes the page and Stop can terminate it. stdin comes from the Input
// box (input() echoes like a terminal and raises EOFError when the lines run out). Imports of packages
// Pyodide ships (numpy, pandas, matplotlib, scipy, sympy...) are installed on first use; matplotlib
// figures come back as PNGs.

export const PYODIDE_VERSION = "0.28.3";
const BASE = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

const WORKER = `
importScripts(${JSON.stringify(BASE + "pyodide.js")});
let py = null;
const post = (m) => self.postMessage(m);
const PRELUDE = \`
import builtins, sys, os
os.environ["MPLBACKEND"] = "AGG"
import warnings
warnings.filterwarnings("ignore", message=".*non-interactive.*")
def _nk_input(prompt=""):
    sys.stdout.write(str(prompt)); sys.stdout.flush()
    line = sys.stdin.readline()
    if not line:
        raise EOFError("input() ran out of lines: add them in the Input box")
    line = line.rstrip("\\\\n")
    sys.stdout.write(line + "\\\\n"); sys.stdout.flush()
    return line
builtins.input = _nk_input
\`;
const FIGS = \`
import sys
_nk_figs = []
if "matplotlib.pyplot" in sys.modules:
    import io, base64
    _plt = sys.modules["matplotlib.pyplot"]
    for _n in _plt.get_fignums():
        _b = io.BytesIO()
        _plt.figure(_n).savefig(_b, format="png", dpi=110, bbox_inches="tight")
        _nk_figs.append(base64.b64encode(_b.getvalue()).decode())
    _plt.close("all")
\`;
async function init() {
  try {
    py = await loadPyodide({ indexURL: ${JSON.stringify(BASE)} });
    py.runPython(PRELUDE);
    post({ type: "ready", version: py.version, py: py.runPython("import sys; sys.version.split()[0]") });
  } catch (e) {
    post({ type: "fatal", s: String(e && e.message || e) });
  }
}
const ready = init();
self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type !== "run") return;
  await ready;
  if (!py) return;
  const lines = m.stdin ? m.stdin.split("\\n") : [];
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const write = (kind) => { const dec = new TextDecoder(); return { isatty: true, write: (buf) => { post({ type: kind, s: dec.decode(buf, { stream: true }) }); return buf.length; } }; };
  py.setStdout(write("out"));
  py.setStderr(write("err"));
  py.setStdin({ stdin: () => (lines.length ? lines.shift() : null), autoEOF: true });
  const t0 = performance.now();
  let figs = [];
  try {
    if (m.autoPkgs) await py.loadPackagesFromImports(m.code, { messageCallback: (s) => post({ type: "pkg", s }), errorCallback: (s) => post({ type: "pkg", s }) });
    const g = py.globals.get("dict")();
    g.set("__name__", "__main__");
    try {
      await py.runPythonAsync(m.code, { globals: g, filename: "main.py" });
    } finally {
      g.destroy();
    }
  } catch (e) {
    post({ type: "error", s: String(e && e.message || e) });
  }
  try {
    py.runPython(FIGS);
    figs = py.globals.get("_nk_figs").toJs();
  } catch {}
  post({ type: "done", ms: performance.now() - t0, figs });
};
`;

export type Msg =
  | { type: "ready"; version: string; py: string }
  | { type: "fatal"; s: string }
  | { type: "out" | "err" | "pkg" | "error"; s: string }
  | { type: "done"; ms: number; figs: string[] };

/** One interpreter in a worker. `restart` throws it away (the only way to stop running code). */
export class PythonRunner {
  private w: Worker | null = null;
  private url = "";
  constructor(private on: (m: Msg) => void) {}
  start() {
    this.url ||= URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
    this.w = new Worker(this.url);
    this.w.onmessage = (e) => this.on(e.data as Msg);
    this.w.onerror = (e) => this.on({ type: "fatal", s: e.message || "worker error" });
  }
  run(code: string, stdin: string, autoPkgs: boolean) {
    if (!this.w) this.start();
    this.w!.postMessage({ type: "run", code, stdin, autoPkgs });
  }
  restart() {
    this.w?.terminate();
    this.w = null;
    this.start();
  }
  dispose() {
    this.w?.terminate();
    this.w = null;
    if (this.url) URL.revokeObjectURL(this.url);
  }
}

/** Shorter traceback: drop Pyodide's own frames and keep everything from the user's first frame. */
export function cleanTraceback(s: string) {
  const lines = s.replace(/\r/g, "").trimEnd().split("\n");
  const first = lines.findIndex((l) => /^\s*File "main\.py"/.test(l));
  if (first < 0) return lines.filter((l) => !/_pyodide|^\s+\.\.\.<\d+ lines>\.\.\.$/.test(l)).join("\n");
  const head = lines[0].startsWith("Traceback") ? [lines[0]] : [];
  return [...head, ...lines.slice(first)].join("\n");
}

export const EXAMPLES: { id: string; code: string; stdin?: string }[] = [
  {
    id: "hello",
    code: `# Press Ctrl+Enter (or Run) to run this.
name = "World"
print(f"Hello, {name}!")

for i in range(1, 6):
    print(i, "squared is", i * i)
`,
  },
  {
    id: "input",
    code: `# input() reads one line from the Input box below the editor.
name = input("What is your name? ")
age = int(input("How old are you? "))
print(f"Hi {name}, in 10 years you will be {age + 10}.")
`,
    stdin: "Ayesha\n21\n",
  },
  {
    id: "loops",
    code: `# FizzBuzz
for n in range(1, 21):
    if n % 15 == 0:
        print("FizzBuzz")
    elif n % 3 == 0:
        print("Fizz")
    elif n % 5 == 0:
        print("Buzz")
    else:
        print(n)
`,
  },
  {
    id: "functions",
    code: `from functools import lru_cache

@lru_cache(maxsize=None)
def fib(n: int) -> int:
    """The n-th Fibonacci number."""
    return n if n < 2 else fib(n - 1) + fib(n - 2)

print([fib(i) for i in range(15)])
print("fib(100) =", fib(100))
`,
  },
  {
    id: "classes",
    code: `class BankAccount:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        self.balance += amount
        return self

    def withdraw(self, amount):
        if amount > self.balance:
            raise ValueError("Not enough money")
        self.balance -= amount
        return self

    def __repr__(self):
        return f"BankAccount({self.owner!r}, {self.balance})"

acc = BankAccount("Sara").deposit(500).withdraw(120)
print(acc)
acc.withdraw(1000)  # this raises an error: see the traceback
`,
  },
  {
    id: "data",
    code: `marks = {"Ali": 78, "Sara": 92, "Omar": 65, "Hina": 88}

top = sorted(marks.items(), key=lambda kv: kv[1], reverse=True)
for rank, (name, m) in enumerate(top, 1):
    print(f"{rank}. {name:<5} {m:>3} {'#' * (m // 10)}")

average = sum(marks.values()) / len(marks)
print(f"Average: {average:.1f}")
print("Passed:", [n for n, m in marks.items() if m >= 70])
`,
  },
  {
    id: "numpy",
    code: `import numpy as np

a = np.arange(1, 10).reshape(3, 3)
print(a)
print("Transpose:\\n", a.T)
print("Determinant of a + I:", round(np.linalg.det(a + np.eye(3)), 2))
print("Mean of each column:", a.mean(axis=0))
`,
  },
  {
    id: "plot",
    code: `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 200)
plt.plot(x, np.sin(x), label="sin(x)")
plt.plot(x, np.cos(x), label="cos(x)")
plt.title("Sine and cosine")
plt.legend()
plt.grid(True)
plt.show()
`,
  },
];
