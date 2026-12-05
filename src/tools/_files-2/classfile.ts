// Java .class file parser and bytecode disassembler (JVM spec chapter 4 and 6). Structure only: this does not
// rebuild Java source.

export type CpEntry = { tag: number; v: unknown };
export type Member = { access: number; name: string; desc: string; attrs: Attr[]; code?: Code; signature?: string; constant?: string; exceptions?: string[] };
export type Attr = { name: string; data: Uint8Array };
export type Code = { maxStack: number; maxLocals: number; code: Uint8Array; handlers: { start: number; end: number; handler: number; type: string }[]; lines: Map<number, number> };
export type ClassFile = {
  minor: number;
  major: number;
  java: string;
  cp: (CpEntry | null)[];
  access: number;
  name: string;
  superName: string | null;
  interfaces: string[];
  fields: Member[];
  methods: Member[];
  attrs: Attr[];
  sourceFile?: string;
  signature?: string;
  inner: { inner: string; outer: string | null; name: string | null; access: number }[];
};

export const TAGS: Record<number, string> = { 1: "Utf8", 3: "Integer", 4: "Float", 5: "Long", 6: "Double", 7: "Class", 8: "String", 9: "Fieldref", 10: "Methodref", 11: "InterfaceMethodref", 12: "NameAndType", 15: "MethodHandle", 16: "MethodType", 17: "Dynamic", 18: "InvokeDynamic", 19: "Module", 20: "Package" };

export function javaVersion(major: number) {
  if (major >= 49) return `Java ${major - 44}`;
  return { 45: "Java 1.1", 46: "Java 1.2", 47: "Java 1.3", 48: "Java 1.4" }[major] ?? `major ${major}`;
}

class R {
  p = 0;
  dv: DataView;
  constructor(public b: Uint8Array) {
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u1() {
    return this.b[this.p++];
  }
  u2() {
    const v = this.dv.getUint16(this.p);
    this.p += 2;
    return v;
  }
  u4() {
    const v = this.dv.getUint32(this.p);
    this.p += 4;
    return v;
  }
  i4() {
    const v = this.dv.getInt32(this.p);
    this.p += 4;
    return v;
  }
  bytes(n: number) {
    if (this.p + n > this.b.length) throw new Error("truncated");
    const v = this.b.subarray(this.p, this.p + n);
    this.p += n;
    return v;
  }
}

/** Java's "modified UTF-8". */
function mutf8(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; ) {
    const x = b[i++];
    if (x < 0x80) s += String.fromCharCode(x);
    else if ((x & 0xe0) === 0xc0) s += String.fromCharCode(((x & 0x1f) << 6) | (b[i++] & 0x3f));
    else s += String.fromCharCode(((x & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f));
  }
  return s;
}

export function parseClass(bytes: Uint8Array): ClassFile {
  const r = new R(bytes);
  if (r.u4() !== 0xcafebabe) throw new Error("not-class");
  const minor = r.u2();
  const major = r.u2();
  const n = r.u2();
  const cp: (CpEntry | null)[] = [null];
  for (let i = 1; i < n; i++) {
    const tag = r.u1();
    let v: unknown;
    switch (tag) {
      case 1:
        v = mutf8(r.bytes(r.u2()));
        break;
      case 3:
        v = r.i4();
        break;
      case 4:
        v = r.dv.getFloat32((r.p += 4) - 4);
        break;
      case 5:
        v = r.dv.getBigInt64((r.p += 8) - 8);
        break;
      case 6:
        v = r.dv.getFloat64((r.p += 8) - 8);
        break;
      case 7:
      case 8:
      case 16:
      case 19:
      case 20:
        v = r.u2();
        break;
      case 9:
      case 10:
      case 11:
      case 12:
      case 17:
      case 18:
        v = [r.u2(), r.u2()];
        break;
      case 15:
        v = [r.u1(), r.u2()];
        break;
      default:
        throw new Error(`bad constant tag ${tag} at #${i}`);
    }
    cp.push({ tag, v });
    if (tag === 5 || tag === 6) (cp.push(null), i++);
  }
  const utf = (i: number) => (cp[i]?.tag === 1 ? (cp[i]!.v as string) : `#${i}`);
  const cls = (i: number) => (i && cp[i]?.tag === 7 ? utf(cp[i]!.v as number) : `#${i}`);
  const readAttrs = () => {
    const out: Attr[] = [];
    const c = r.u2();
    for (let i = 0; i < c; i++) {
      const name = utf(r.u2());
      out.push({ name, data: r.bytes(r.u4()) });
    }
    return out;
  };
  const access = r.u2();
  const thisI = r.u2();
  const superI = r.u2();
  const interfaces: string[] = [];
  for (let i = r.u2(); i > 0; i--) interfaces.push(cls(r.u2()));
  const readMembers = (): Member[] => {
    const out: Member[] = [];
    for (let i = r.u2(); i > 0; i--) {
      const m: Member = { access: r.u2(), name: utf(r.u2()), desc: utf(r.u2()), attrs: readAttrs() };
      for (const a of m.attrs) {
        const ar = new R(a.data);
        if (a.name === "Signature") m.signature = utf(ar.u2());
        if (a.name === "ConstantValue") m.constant = cpString(cp, ar.u2());
        if (a.name === "Exceptions") {
          m.exceptions = [];
          for (let k = ar.u2(); k > 0; k--) m.exceptions.push(cls(ar.u2()));
        }
        if (a.name === "Code") {
          const maxStack = ar.u2();
          const maxLocals = ar.u2();
          const code = ar.bytes(ar.u4());
          const handlers = [];
          for (let k = ar.u2(); k > 0; k--) {
            const start = ar.u2(),
              end = ar.u2(),
              handler = ar.u2(),
              t = ar.u2();
            handlers.push({ start, end, handler, type: t ? cls(t) : "any" });
          }
          const lines = new Map<number, number>();
          for (let k = ar.u2(); k > 0; k--) {
            const an = utf(ar.u2());
            const ad = ar.bytes(ar.u4());
            if (an === "LineNumberTable") {
              const lr = new R(ad);
              for (let q = lr.u2(); q > 0; q--) {
                const pc = lr.u2();
                lines.set(pc, lr.u2());
              }
            }
          }
          m.code = { maxStack, maxLocals, code, handlers, lines };
        }
      }
      out.push(m);
    }
    return out;
  };
  const fields = readMembers();
  const methods = readMembers();
  const attrs = readAttrs();
  const cf: ClassFile = { minor, major, java: javaVersion(major), cp, access, name: cls(thisI), superName: superI ? cls(superI) : null, interfaces, fields, methods, attrs, inner: [] };
  for (const a of attrs) {
    const ar = new R(a.data);
    if (a.name === "SourceFile") cf.sourceFile = utf(ar.u2());
    if (a.name === "Signature") cf.signature = utf(ar.u2());
    if (a.name === "InnerClasses")
      for (let k = ar.u2(); k > 0; k--) {
        const ii = ar.u2(),
          oi = ar.u2(),
          ni = ar.u2(),
          acc = ar.u2();
        cf.inner.push({ inner: cls(ii), outer: oi ? cls(oi) : null, name: ni ? utf(ni) : null, access: acc });
      }
  }
  return cf;
}

/** Human-readable value of a constant pool entry. */
export function cpString(cp: (CpEntry | null)[], i: number): string {
  const e = cp[i];
  if (!e) return `#${i}`;
  const v = e.v;
  const ref = (j: number) => cpString(cp, j);
  switch (e.tag) {
    case 1:
      return v as string;
    case 3:
    case 4:
      return String(v);
    case 5:
      return `${v}L`;
    case 6:
      return `${v}d`;
    case 7:
      return ref(v as number).replace(/\//g, ".");
    case 8:
      return JSON.stringify(ref(v as number));
    case 9:
    case 10:
    case 11: {
      const [c, nt] = v as [number, number];
      const [nm, desc] = (cp[nt]?.v as [number, number]) ?? [0, 0];
      return `${ref(c)}.${ref(nm)}:${ref(desc)}`;
    }
    case 12: {
      const [nm, desc] = v as [number, number];
      return `${ref(nm)}:${ref(desc)}`;
    }
    case 15: {
      const [kind, r] = v as [number, number];
      return `${["", "getField", "getStatic", "putField", "putStatic", "invokeVirtual", "invokeStatic", "invokeSpecial", "newInvokeSpecial", "invokeInterface"][kind] ?? kind} ${ref(r)}`;
    }
    case 16:
      return ref(v as number);
    case 17:
    case 18: {
      const [bsm, nt] = v as [number, number];
      return `#${bsm}:${ref(nt)}`;
    }
    case 19:
    case 20:
      return ref(v as number);
  }
  return `#${i}`;
}

// ---- descriptors and access flags ----

const PRIM: Record<string, string> = { B: "byte", C: "char", D: "double", F: "float", I: "int", J: "long", S: "short", Z: "boolean", V: "void" };

/** Parse one field type at s[i]; returns [type, next index]. */
function oneType(s: string, i: number): [string, number] {
  let dims = 0;
  while (s[i] === "[") (dims++, i++);
  let t: string;
  if (s[i] === "L") {
    const end = s.indexOf(";", i);
    t = s.slice(i + 1, end).replace(/\//g, ".");
    i = end + 1;
  } else t = PRIM[s[i++]] ?? "?";
  return [t.replace(/^java\.lang\.(?=[A-Z]\w*$)/, "") + "[]".repeat(dims), i];
}
export function fieldType(desc: string) {
  return oneType(desc, 0)[0];
}
export function methodSig(desc: string): { params: string[]; ret: string } {
  const params: string[] = [];
  let i = 1;
  while (i < desc.length && desc[i] !== ")") {
    const [t, n] = oneType(desc, i);
    params.push(t);
    i = n;
  }
  return { params, ret: oneType(desc, i + 1)[0] };
}

export function classFlags(a: number) {
  const out: string[] = [];
  if (a & 0x0001) out.push("public");
  if (a & 0x0400 && !(a & 0x0200)) out.push("abstract");
  if (a & 0x0010) out.push("final");
  out.push(a & 0x2000 ? "@interface" : a & 0x0200 ? "interface" : a & 0x4000 ? "enum" : a & 0x8000 ? "module" : "class");
  return out.join(" ");
}
export function memberFlags(a: number, method: boolean) {
  const out: string[] = [];
  if (a & 0x0001) out.push("public");
  if (a & 0x0002) out.push("private");
  if (a & 0x0004) out.push("protected");
  if (a & 0x0008) out.push("static");
  if (a & 0x0010) out.push("final");
  if (method) {
    if (a & 0x0020) out.push("synchronized");
    if (a & 0x0100) out.push("native");
    if (a & 0x0400) out.push("abstract");
    if (a & 0x0800) out.push("strictfp");
  } else {
    if (a & 0x0040) out.push("volatile");
    if (a & 0x0080) out.push("transient");
  }
  return out.join(" ");
}
export function memberTags(a: number, method: boolean) {
  const out: string[] = [];
  if (a & 0x1000) out.push("synthetic");
  if (method && a & 0x0040) out.push("bridge");
  if (method && a & 0x0080) out.push("varargs");
  if (!method && a & 0x4000) out.push("enum constant");
  return out;
}

const short = (n: string) => n.replace(/\//g, ".").replace(/^java\.lang\.(?=[A-Z]\w*$)/, "");

/** Java-like declaration of the class (signatures only, no bodies). */
export function declaration(cf: ClassFile) {
  const simple = cf.name.split("/").pop()!.replace(/\$/g, ".");
  const pkg = cf.name.includes("/") ? cf.name.slice(0, cf.name.lastIndexOf("/")).replace(/\//g, ".") : "";
  const isIface = !!(cf.access & 0x0200);
  const isEnum = !!(cf.access & 0x4000);
  let head = `${classFlags(cf.access)} ${simple}`;
  if (cf.superName && cf.superName !== "java/lang/Object" && !isEnum && !(cf.superName === "java/lang/Record")) head += ` extends ${short(cf.superName)}`;
  if (cf.superName === "java/lang/Record") head = head.replace(/\bclass\b/, "record");
  if (cf.interfaces.length) head += ` ${isIface ? "extends" : "implements"} ${cf.interfaces.map(short).join(", ")}`;
  const lines: string[] = [];
  if (pkg) lines.push(`package ${pkg};`, "");
  lines.push(`${head} {`);
  for (const f of cf.fields) {
    if (f.access & 0x1000) continue;
    const flags = memberFlags(f.access, false);
    lines.push(`    ${flags ? flags + " " : ""}${fieldType(f.desc)} ${f.name}${f.constant !== undefined ? " = " + f.constant : ""};`);
  }
  if (cf.fields.length) lines.push("");
  for (const m of cf.methods) {
    if (m.access & 0x1000) continue;
    if (m.name === "<clinit>") {
      lines.push("    static { ... }");
      continue;
    }
    const sig = methodSig(m.desc);
    let flags = memberFlags(m.access, true);
    if (isIface) flags = flags.replace(/\bpublic\b\s?/, "").replace(/\babstract\b\s?/, "").trim();
    const name = m.name === "<init>" ? simple.split(".").pop()! : `${sig.ret} ${m.name}`;
    const params = sig.params.map((p, i) => (i === sig.params.length - 1 && m.access & 0x0080 ? p.replace(/\[\]$/, "...") : p) + ` arg${i}`);
    const thr = m.exceptions?.length ? ` throws ${m.exceptions.map(short).join(", ")}` : "";
    lines.push(`    ${flags ? flags + " " : ""}${name}(${params.join(", ")})${thr}${m.code ? " { ... }" : ";"}`);
  }
  lines.push("}");
  return lines.join("\n");
}

// ---- bytecode ----

const OPS = (
  "nop aconst_null iconst_m1 iconst_0 iconst_1 iconst_2 iconst_3 iconst_4 iconst_5 lconst_0 lconst_1 fconst_0 fconst_1 fconst_2 dconst_0 dconst_1 " +
  "bipush sipush ldc ldc_w ldc2_w iload lload fload dload aload " +
  "iload_0 iload_1 iload_2 iload_3 lload_0 lload_1 lload_2 lload_3 fload_0 fload_1 fload_2 fload_3 dload_0 dload_1 dload_2 dload_3 aload_0 aload_1 aload_2 aload_3 " +
  "iaload laload faload daload aaload baload caload saload istore lstore fstore dstore astore " +
  "istore_0 istore_1 istore_2 istore_3 lstore_0 lstore_1 lstore_2 lstore_3 fstore_0 fstore_1 fstore_2 fstore_3 dstore_0 dstore_1 dstore_2 dstore_3 astore_0 astore_1 astore_2 astore_3 " +
  "iastore lastore fastore dastore aastore bastore castore sastore pop pop2 dup dup_x1 dup_x2 dup2 dup2_x1 dup2_x2 swap " +
  "iadd ladd fadd dadd isub lsub fsub dsub imul lmul fmul dmul idiv ldiv fdiv ddiv irem lrem frem drem ineg lneg fneg dneg " +
  "ishl lshl ishr lshr iushr lushr iand land ior lor ixor lxor iinc " +
  "i2l i2f i2d l2i l2f l2d f2i f2l f2d d2i d2l d2f i2b i2c i2s lcmp fcmpl fcmpg dcmpl dcmpg " +
  "ifeq ifne iflt ifge ifgt ifle if_icmpeq if_icmpne if_icmplt if_icmpge if_icmpgt if_icmple if_acmpeq if_acmpne " +
  "goto jsr ret tableswitch lookupswitch ireturn lreturn freturn dreturn areturn return " +
  "getstatic putstatic getfield putfield invokevirtual invokespecial invokestatic invokeinterface invokedynamic " +
  "new newarray anewarray arraylength athrow checkcast instanceof monitorenter monitorexit wide multianewarray ifnull ifnonnull goto_w jsr_w"
).split(" ");
const ATYPE: Record<number, string> = { 4: "boolean", 5: "char", 6: "float", 7: "double", 8: "byte", 9: "short", 10: "int", 11: "long" };

export type Insn = { pc: number; op: string; args: string; comment: string };

export function disassemble(code: Uint8Array, cp: (CpEntry | null)[]): Insn[] {
  const r = new R(code);
  const out: Insn[] = [];
  const s1 = () => (r.u1() << 24) >> 24;
  const s2 = () => (r.u2() << 16) >> 16;
  while (r.p < code.length) {
    const pc = r.p;
    const opc = r.u1();
    const op = OPS[opc] ?? `<0x${opc.toString(16)}>`;
    let args = "";
    let comment = "";
    const cpArg = (i: number) => ((args = `#${i}`), (comment = cpString(cp, i)));
    if (opc === 0x10) args = String(s1());
    else if (opc === 0x11) args = String(s2());
    else if (opc === 0x12) cpArg(r.u1());
    else if (opc === 0x13 || opc === 0x14) cpArg(r.u2());
    else if ((opc >= 0x15 && opc <= 0x19) || (opc >= 0x36 && opc <= 0x3a) || opc === 0xa9) args = String(r.u1());
    else if (opc === 0x84) args = `${r.u1()}, ${s1()}`;
    else if ((opc >= 0x99 && opc <= 0xa8) || opc === 0xc6 || opc === 0xc7) args = String(pc + s2());
    else if (opc === 0xc8 || opc === 0xc9) args = String(pc + r.i4());
    else if (opc >= 0xb2 && opc <= 0xb8) cpArg(r.u2());
    else if (opc === 0xb9) {
      cpArg(r.u2());
      args += `, ${r.u1()}`;
      r.u1();
    } else if (opc === 0xba) {
      cpArg(r.u2());
      r.u2();
    } else if (opc === 0xbb || opc === 0xbd || opc === 0xc0 || opc === 0xc1) cpArg(r.u2());
    else if (opc === 0xbc) args = ATYPE[r.u1()] ?? "?";
    else if (opc === 0xc5) {
      cpArg(r.u2());
      args += `, ${r.u1()}`;
    } else if (opc === 0xc4) {
      const inner = r.u1();
      args = `${OPS[inner]} ${r.u2()}`;
      if (inner === 0x84) args += `, ${s2()}`;
    } else if (opc === 0xaa) {
      while (r.p % 4) r.p++;
      const def = r.i4(),
        lo = r.i4(),
        hi = r.i4();
      const cases: string[] = [];
      for (let k = lo; k <= hi; k++) cases.push(`${k}: ${pc + r.i4()}`);
      args = `{ ${cases.join(", ")}, default: ${pc + def} }`;
    } else if (opc === 0xab) {
      while (r.p % 4) r.p++;
      const def = r.i4();
      const n = r.i4();
      const cases: string[] = [];
      for (let k = 0; k < n; k++) {
        const key = r.i4();
        cases.push(`${key}: ${pc + r.i4()}`);
      }
      args = `{ ${cases.join(", ")}, default: ${pc + def} }`;
    }
    out.push({ pc, op, args, comment });
  }
  return out;
}

export function listing(cf: ClassFile, m: Member) {
  if (!m.code) return "";
  const ins = disassemble(m.code.code, cf.cp);
  const lines = [`// max stack ${m.code.maxStack}, max locals ${m.code.maxLocals}, ${m.code.code.length} bytes`];
  for (const i of ins) {
    const ln = m.code.lines.get(i.pc);
    lines.push(`${ln !== undefined ? `L${ln}`.padEnd(7) : "       "}${String(i.pc).padStart(5)}: ${i.op.padEnd(16)}${i.args.padEnd(i.comment ? 10 : 0)}${i.comment ? ` // ${i.comment}` : ""}`.trimEnd());
  }
  if (m.code.handlers.length) {
    lines.push("", "// exception table: from to target type");
    for (const h of m.code.handlers) lines.push(`//   ${h.start} ${h.end} ${h.handler} ${h.type.replace(/\//g, ".")}`);
  }
  return lines.join("\n");
}
