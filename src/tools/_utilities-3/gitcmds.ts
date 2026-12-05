// Git task recipes: each task has form fields and builds a list of commands, every command with
// an explanation key (x_<key> in the strings) and optional {vars} for that explanation.

export type Danger = "safe" | "rewrite" | "destructive";
export type FieldDef =
  | { key: string; kind: "text"; def: string; ph?: string; optional?: boolean }
  | { key: string; kind: "num"; def: number; min: number; max: number }
  | { key: string; kind: "check"; def: boolean }
  | { key: string; kind: "select"; def: string; options: string[] };
export type Values = Record<string, string | number | boolean>;
export interface Step {
  cmd: string;
  ex: string;
  vars?: Record<string, string | number>;
}
export interface Task {
  id: string;
  group: "undo" | "branch" | "commit" | "remote" | "inspect" | "cleanup";
  fields: FieldDef[];
  danger: (v: Values) => Danger;
  build: (v: Values) => Step[];
  note?: string;
}

/** Quote a value for POSIX shells only when it needs it. */
export function q(s: string): string {
  if (s === "") return "''";
  return /^[\w./@:+=,^~-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'";
}
const s = (v: Values, k: string) => String(v[k] ?? "").trim();
const n = (v: Values, k: string) => Number(v[k] ?? 1);
const b = (v: Values, k: string) => Boolean(v[k]);
const opt = (cond: boolean, x: string) => (cond ? " " + x : "");
const orPh = (v: Values, k: string, ph: string) => s(v, k) || ph;

export const GROUPS = ["undo", "commit", "branch", "remote", "inspect", "cleanup"] as const;

export const TASKS: Task[] = [
  {
    id: "undoLastCommit",
    group: "undo",
    fields: [
      { key: "count", kind: "num", def: 1, min: 1, max: 50 },
      { key: "keep", kind: "select", def: "soft", options: ["soft", "mixed", "hard"] },
    ],
    danger: (v) => (v.keep === "hard" ? "destructive" : "rewrite"),
    build: (v) => [{ cmd: `git reset --${v.keep} HEAD~${n(v, "count")}`, ex: `reset_${v.keep}`, vars: { n: n(v, "count") } }],
    note: "pushedUseRevert",
  },
  {
    id: "amendCommit",
    group: "commit",
    fields: [
      { key: "message", kind: "text", def: "", ph: "Fix typo in README", optional: true },
      { key: "addAll", kind: "check", def: false },
    ],
    danger: () => "rewrite",
    build: (v) => {
      const out: Step[] = [];
      if (b(v, "addAll")) out.push({ cmd: "git add -A", ex: "addAll" });
      out.push(s(v, "message") ? { cmd: `git commit --amend -m ${q(s(v, "message"))}`, ex: "amendMsg" } : { cmd: "git commit --amend --no-edit", ex: "amendNoEdit" });
      return out;
    },
    note: "pushedForce",
  },
  {
    id: "revertCommit",
    group: "undo",
    fields: [
      { key: "hash", kind: "text", def: "", ph: "a1b2c3d" },
      { key: "isMerge", kind: "check", def: false },
      { key: "noCommit", kind: "check", def: false },
    ],
    danger: () => "safe",
    build: (v) => [{ cmd: `git revert${opt(b(v, "isMerge"), "-m 1")}${opt(b(v, "noCommit"), "--no-commit")} ${orPh(v, "hash", "<commit>")}`, ex: b(v, "isMerge") ? "revertMerge" : b(v, "noCommit") ? "revertNoCommit" : "revert" }],
  },
  {
    id: "discardChanges",
    group: "undo",
    fields: [
      { key: "path", kind: "text", def: ".", ph: "src/app.ts" },
      { key: "staged", kind: "check", def: false },
    ],
    danger: () => "destructive",
    build: (v) => [{ cmd: `git restore${opt(b(v, "staged"), "--staged --worktree")} -- ${q(orPh(v, "path", "."))}`, ex: b(v, "staged") ? "restoreBoth" : "restore" }],
  },
  {
    id: "unstageFile",
    group: "undo",
    fields: [{ key: "path", kind: "text", def: ".", ph: "src/app.ts" }],
    danger: () => "safe",
    build: (v) => [{ cmd: `git restore --staged -- ${q(orPh(v, "path", "."))}`, ex: "unstage" }],
  },
  {
    id: "recoverLost",
    group: "undo",
    fields: [
      { key: "hash", kind: "text", def: "", ph: "HEAD@{2}", optional: true },
      { key: "branch", kind: "text", def: "recovered", ph: "recovered" },
    ],
    danger: () => "safe",
    build: (v) => [
      { cmd: "git reflog -n 30", ex: "reflog" },
      { cmd: `git branch ${q(orPh(v, "branch", "recovered"))} ${q(orPh(v, "hash", "HEAD@{1}"))}`, ex: "branchAt" },
    ],
  },
  {
    id: "squashCommits",
    group: "commit",
    fields: [
      { key: "count", kind: "num", def: 3, min: 2, max: 100 },
      { key: "message", kind: "text", def: "", ph: "Add checkout flow" },
      { key: "method", kind: "select", def: "reset", options: ["reset", "rebase"] },
    ],
    danger: () => "rewrite",
    build: (v) =>
      v.method === "rebase"
        ? [{ cmd: `git rebase -i HEAD~${n(v, "count")}`, ex: "rebaseInteractive", vars: { n: n(v, "count") } }]
        : [
            { cmd: `git reset --soft HEAD~${n(v, "count")}`, ex: "squashReset", vars: { n: n(v, "count") } },
            { cmd: `git commit -m ${q(orPh(v, "message", "Squashed commit"))}`, ex: "commitMsg" },
          ],
    note: "pushedForce",
  },
  {
    id: "cherryPick",
    group: "commit",
    fields: [
      { key: "hashes", kind: "text", def: "", ph: "a1b2c3d e4f5a6b" },
      { key: "noCommit", kind: "check", def: false },
      { key: "recordOrigin", kind: "check", def: true },
    ],
    danger: () => "safe",
    build: (v) => [{ cmd: `git cherry-pick${opt(b(v, "recordOrigin"), "-x")}${opt(b(v, "noCommit"), "--no-commit")} ${(s(v, "hashes") || "<commit>").split(/[\s,]+/).filter(Boolean).join(" ")}`, ex: "cherryPick" }],
  },
  {
    id: "changeAuthor",
    group: "commit",
    fields: [
      { key: "name", kind: "text", def: "", ph: "Ada Lovelace" },
      { key: "email", kind: "text", def: "", ph: "ada@example.com" },
      { key: "setConfig", kind: "check", def: true },
    ],
    danger: () => "rewrite",
    build: (v) => {
      const name = orPh(v, "name", "Your Name");
      const email = orPh(v, "email", "you@example.com");
      const out: Step[] = [{ cmd: `git commit --amend --no-edit --author=${q(`${name} <${email}>`)}`, ex: "amendAuthor" }];
      if (b(v, "setConfig")) out.push({ cmd: `git config user.name ${q(name)}`, ex: "configName" }, { cmd: `git config user.email ${q(email)}`, ex: "configEmail" });
      return out;
    },
    note: "pushedForce",
  },
  {
    id: "moveToNewBranch",
    group: "commit",
    fields: [
      { key: "branch", kind: "text", def: "", ph: "feature/login" },
      { key: "count", kind: "num", def: 1, min: 1, max: 50 },
    ],
    danger: () => "rewrite",
    build: (v) => {
      const br = q(orPh(v, "branch", "new-branch"));
      return [
        { cmd: `git branch ${br}`, ex: "branchHere" },
        { cmd: `git reset --keep HEAD~${n(v, "count")}`, ex: "resetKeep", vars: { n: n(v, "count") } },
        { cmd: `git switch ${br}`, ex: "switch" },
      ];
    },
  },
  {
    id: "createBranch",
    group: "branch",
    fields: [
      { key: "branch", kind: "text", def: "", ph: "feature/login" },
      { key: "from", kind: "text", def: "", ph: "main", optional: true },
      { key: "push", kind: "check", def: false },
    ],
    danger: () => "safe",
    build: (v) => {
      const br = q(orPh(v, "branch", "new-branch"));
      const out: Step[] = [{ cmd: `git switch -c ${br}${s(v, "from") ? " " + q(s(v, "from")) : ""}`, ex: s(v, "from") ? "switchCreateFrom" : "switchCreate" }];
      if (b(v, "push")) out.push({ cmd: `git push -u origin ${br}`, ex: "pushUpstream" });
      return out;
    },
  },
  {
    id: "renameBranch",
    group: "branch",
    fields: [
      { key: "oldName", kind: "text", def: "", ph: "fix-bug", optional: true },
      { key: "newName", kind: "text", def: "", ph: "fix/login-redirect" },
      { key: "remote", kind: "check", def: true },
    ],
    danger: (v) => (b(v, "remote") ? "rewrite" : "safe"),
    build: (v) => {
      const nn = q(orPh(v, "newName", "new-name"));
      const old = s(v, "oldName");
      const out: Step[] = [{ cmd: `git branch -m ${old ? q(old) + " " : ""}${nn}`, ex: old ? "renameOther" : "renameCurrent" }];
      if (b(v, "remote")) {
        out.push({ cmd: `git push origin -u ${nn}`, ex: "pushUpstream" });
        out.push({ cmd: `git push origin --delete ${q(old || "<old-name>")}`, ex: "deleteRemote" });
      }
      return out;
    },
  },
  {
    id: "deleteBranch",
    group: "branch",
    fields: [
      { key: "branch", kind: "text", def: "", ph: "feature/old" },
      { key: "force", kind: "check", def: false },
      { key: "remote", kind: "check", def: false },
    ],
    danger: (v) => (b(v, "force") || b(v, "remote") ? "destructive" : "safe"),
    build: (v) => {
      const br = q(orPh(v, "branch", "<branch>"));
      const out: Step[] = [{ cmd: `git branch ${b(v, "force") ? "-D" : "-d"} ${br}`, ex: b(v, "force") ? "deleteForce" : "deleteSafe" }];
      if (b(v, "remote")) out.push({ cmd: `git push origin --delete ${br}`, ex: "deleteRemote" });
      return out;
    },
  },
  {
    id: "updateFromMain",
    group: "branch",
    fields: [
      { key: "base", kind: "text", def: "main", ph: "main" },
      { key: "method", kind: "select", def: "rebase", options: ["rebase", "merge"] },
    ],
    danger: (v) => (v.method === "rebase" ? "rewrite" : "safe"),
    build: (v) => {
      const base = q(orPh(v, "base", "main"));
      return [
        { cmd: "git fetch origin", ex: "fetch" },
        v.method === "rebase" ? { cmd: `git rebase origin/${base}`, ex: "rebaseOnto", vars: { base: s(v, "base") || "main" } } : { cmd: `git merge origin/${base}`, ex: "mergeFrom", vars: { base: s(v, "base") || "main" } },
      ];
    },
    note: "rebasePushed",
  },
  {
    id: "stashChanges",
    group: "commit",
    fields: [
      { key: "message", kind: "text", def: "", ph: "WIP: header layout", optional: true },
      { key: "untracked", kind: "check", def: true },
    ],
    danger: () => "safe",
    build: (v) => [
      { cmd: `git stash push${opt(b(v, "untracked"), "-u")}${s(v, "message") ? " -m " + q(s(v, "message")) : ""}`, ex: b(v, "untracked") ? "stashU" : "stash" },
      { cmd: "git stash list", ex: "stashList" },
      { cmd: "git stash pop", ex: "stashPop" },
    ],
  },
  {
    id: "forcePushSafe",
    group: "remote",
    fields: [{ key: "branch", kind: "text", def: "", ph: "feature/login" }],
    danger: () => "rewrite",
    build: (v) => [{ cmd: `git push --force-with-lease origin ${q(orPh(v, "branch", "HEAD"))}`, ex: "forceLease" }],
  },
  {
    id: "setUpstream",
    group: "remote",
    fields: [
      { key: "remoteName", kind: "text", def: "origin", ph: "origin" },
      { key: "branch", kind: "text", def: "", ph: "feature/login", optional: true },
    ],
    danger: () => "safe",
    build: (v) => [{ cmd: `git push -u ${q(orPh(v, "remoteName", "origin"))} ${q(orPh(v, "branch", "HEAD"))}`, ex: "pushUpstream" }],
  },
  {
    id: "changeRemote",
    group: "remote",
    fields: [
      { key: "remoteName", kind: "text", def: "origin", ph: "origin" },
      { key: "url", kind: "text", def: "", ph: "git@github.com:me/repo.git" },
    ],
    danger: () => "safe",
    build: (v) => [
      { cmd: `git remote set-url ${q(orPh(v, "remoteName", "origin"))} ${q(orPh(v, "url", "<url>"))}`, ex: "setUrl" },
      { cmd: "git remote -v", ex: "remoteList" },
    ],
  },
  {
    id: "tagRelease",
    group: "remote",
    fields: [
      { key: "tag", kind: "text", def: "v1.0.0", ph: "v1.0.0" },
      { key: "message", kind: "text", def: "", ph: "Release 1.0.0", optional: true },
      { key: "push", kind: "check", def: true },
    ],
    danger: () => "safe",
    build: (v) => {
      const tag = q(orPh(v, "tag", "v1.0.0"));
      const out: Step[] = [{ cmd: `git tag -a ${tag} -m ${q(s(v, "message") || "Release " + (s(v, "tag") || "v1.0.0"))}`, ex: "tagAnnotated" }];
      if (b(v, "push")) out.push({ cmd: `git push origin ${tag}`, ex: "pushTag" });
      return out;
    },
  },
  {
    id: "deleteTag",
    group: "remote",
    fields: [
      { key: "tag", kind: "text", def: "", ph: "v1.0.0" },
      { key: "remote", kind: "check", def: true },
    ],
    danger: (v) => (b(v, "remote") ? "destructive" : "safe"),
    build: (v) => {
      const tag = q(orPh(v, "tag", "<tag>"));
      const out: Step[] = [{ cmd: `git tag -d ${tag}`, ex: "tagDelete" }];
      if (b(v, "remote")) out.push({ cmd: `git push origin --delete ${tag}`, ex: "tagDeleteRemote" });
      return out;
    },
  },
  {
    id: "viewHistory",
    group: "inspect",
    fields: [
      { key: "count", kind: "num", def: 20, min: 1, max: 500 },
      { key: "graph", kind: "check", def: true },
      { key: "author", kind: "text", def: "", ph: "Ada", optional: true },
      { key: "since", kind: "text", def: "", ph: "2 weeks ago", optional: true },
      { key: "path", kind: "text", def: "", ph: "src/app.ts", optional: true },
    ],
    danger: () => "safe",
    build: (v) => [
      {
        cmd: `git log --oneline${opt(b(v, "graph"), "--graph --decorate")} -n ${n(v, "count")}${s(v, "author") ? " --author=" + q(s(v, "author")) : ""}${s(v, "since") ? " --since=" + q(s(v, "since")) : ""}${s(v, "path") ? " -- " + q(s(v, "path")) : ""}`,
        ex: "log",
        vars: { n: n(v, "count") },
      },
    ],
  },
  {
    id: "compareBranches",
    group: "inspect",
    fields: [
      { key: "base", kind: "text", def: "main", ph: "main" },
      { key: "branch", kind: "text", def: "", ph: "feature/login" },
      { key: "statOnly", kind: "check", def: true },
    ],
    danger: () => "safe",
    build: (v) => {
      const a = q(orPh(v, "base", "main"));
      const c = q(orPh(v, "branch", "HEAD"));
      return [
        { cmd: `git log --oneline ${a}..${c}`, ex: "logRange" },
        { cmd: `git diff${opt(b(v, "statOnly"), "--stat")} ${a}...${c}`, ex: "diffTriple" },
      ];
    },
  },
  {
    id: "blameLines",
    group: "inspect",
    fields: [
      { key: "path", kind: "text", def: "", ph: "src/app.ts" },
      { key: "lines", kind: "text", def: "", ph: "10,25", optional: true },
    ],
    danger: () => "safe",
    build: (v) => [{ cmd: `git blame -w -C${s(v, "lines") ? " -L " + q(s(v, "lines")) : ""} -- ${q(orPh(v, "path", "<file>"))}`, ex: "blame" }],
  },
  {
    id: "findBadCommit",
    group: "inspect",
    fields: [
      { key: "good", kind: "text", def: "", ph: "v1.2.0" },
      { key: "bad", kind: "text", def: "HEAD", ph: "HEAD" },
      { key: "testCmd", kind: "text", def: "", ph: "npm test", optional: true },
    ],
    danger: () => "safe",
    build: (v) => {
      const out: Step[] = [
        { cmd: "git bisect start", ex: "bisectStart" },
        { cmd: `git bisect bad ${q(orPh(v, "bad", "HEAD"))}`, ex: "bisectBad" },
        { cmd: `git bisect good ${q(orPh(v, "good", "<good-commit>"))}`, ex: "bisectGood" },
      ];
      if (s(v, "testCmd")) out.push({ cmd: `git bisect run ${s(v, "testCmd")}`, ex: "bisectRun" });
      out.push({ cmd: "git bisect reset", ex: "bisectReset" });
      return out;
    },
  },
  {
    id: "stopTracking",
    group: "cleanup",
    fields: [{ key: "path", kind: "text", def: "", ph: ".env" }],
    danger: () => "safe",
    build: (v) => {
      const p = orPh(v, "path", "<file>");
      return [
        { cmd: `git rm --cached -r -- ${q(p)}`, ex: "rmCached" },
        { cmd: `echo ${q(p)} >> .gitignore`, ex: "gitignore" },
        { cmd: `git commit -m ${q("Stop tracking " + p)}`, ex: "commitMsg" },
      ];
    },
    note: "secretsInHistory",
  },
  {
    id: "cleanUntracked",
    group: "cleanup",
    fields: [
      { key: "dirs", kind: "check", def: true },
      { key: "ignored", kind: "check", def: false },
    ],
    danger: () => "destructive",
    build: (v) => {
      const flags = `${b(v, "dirs") ? "d" : ""}${b(v, "ignored") ? "x" : ""}`;
      return [
        { cmd: `git clean -n${flags}`, ex: "cleanDry" },
        { cmd: `git clean -f${flags}`, ex: b(v, "ignored") ? "cleanIgnored" : "cleanForce" },
      ];
    },
  },
  {
    id: "resetToRemote",
    group: "cleanup",
    fields: [{ key: "branch", kind: "text", def: "main", ph: "main" }],
    danger: () => "destructive",
    build: (v) => {
      const br = q(orPh(v, "branch", "main"));
      return [
        { cmd: "git fetch origin", ex: "fetch" },
        { cmd: `git branch backup-before-reset`, ex: "backupBranch" },
        { cmd: `git reset --hard origin/${br}`, ex: "resetHardRemote" },
      ];
    },
  },
];

export function defaults(task: Task): Values {
  const v: Values = {};
  for (const f of task.fields) v[f.key] = f.def;
  return v;
}
