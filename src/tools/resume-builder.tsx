"use client";
import { useMemo } from "react";
import { Input } from "@/components/ui/Input";
import { CopyButton, type ToolProps } from "./kit";
import { DocShell, ListEditor, useDraft } from "./_business-2/DocShell";
import { AccentPicker, Area, PaperFont, Section, TemplatePicker } from "./_business-2/ui";
import { SECTIONS, blankItem, blankJob, blankProject, blankSchool, blankSkill, example, isResume, normalize, resumeDoc, resumeText, type Item, type Resume, type SectionId, type Template } from "./_business-2/resume";

function Two({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

export default function ResumeBuilder({ t, c }: ToolProps) {
  const [r, setR] = useDraft<Resume>("toolkit.business2.resume", () => example(t), isResume);
  const set = <K extends keyof Resume>(k: K, v: Resume[K]) => setR((cur) => ({ ...cur, [k]: v }));
  const doc = useMemo(() => resumeDoc(r, t), [r, t]);
  const fileBase = (r.name.trim() || t.fileBase).replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").toLowerCase() + "-resume";

  const move = (id: SectionId, d: number) => {
    const o = r.order.slice();
    const i = o.indexOf(id);
    const j = i + d;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    set("order", o);
  };
  const toggle = (id: SectionId) => set("hidden", r.hidden.includes(id) ? r.hidden.filter((x) => x !== id) : [...r.hidden, id]);
  const heading = (id: SectionId) => (r.headings[id] || "").trim() || t["sec_" + id];

  const itemsEditor = (key: "certifications" | "custom") => (
    <ListEditor<Item>
      c={c}
      items={r[key]}
      onChange={(v) => set(key, v)}
      make={blankItem}
      addLabel={t.addItem}
      titleOf={(it, i) => it.title || `${t.item} ${i + 1}`}
      render={(it, s) => (
        <>
          <Two>
            <Input label={t.itemTitle} value={it.title} onChange={(e) => s({ title: e.target.value })} dir="auto" />
            <Input label={t.itemSub} value={it.sub} onChange={(e) => s({ sub: e.target.value })} dir="auto" />
          </Two>
          <Input label={t.date} value={it.date} onChange={(e) => s({ date: e.target.value })} dir="auto" />
          <Area label={t.bullets} hint={t.bulletsHint} value={it.desc} onChange={(v) => s({ desc: v })} rows={3} />
        </>
      )}
    />
  );

  const body = (id: SectionId) => {
    switch (id) {
      case "summary":
        return <Area label={t.summary} value={r.summary} onChange={(v) => set("summary", v)} rows={5} hint={t.summaryHint} />;
      case "experience":
        return (
          <ListEditor
            c={c}
            items={r.experience}
            onChange={(v) => set("experience", v)}
            make={blankJob}
            addLabel={t.addJob}
            titleOf={(j, i) => [j.role, j.company].filter(Boolean).join(", ") || `${t.job} ${i + 1}`}
            render={(j, s) => (
              <>
                <Two>
                  <Input label={t.role} value={j.role} onChange={(e) => s({ role: e.target.value })} dir="auto" />
                  <Input label={t.company} value={j.company} onChange={(e) => s({ company: e.target.value })} dir="auto" />
                </Two>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input label={t.location} value={j.location} onChange={(e) => s({ location: e.target.value })} dir="auto" />
                  <Input label={t.start} value={j.start} onChange={(e) => s({ start: e.target.value })} placeholder="2021" dir="auto" />
                  <Input label={t.end} value={j.end} onChange={(e) => s({ end: e.target.value })} placeholder={t.present} dir="auto" />
                </div>
                <Area label={t.bullets} hint={t.bulletsHint} value={j.bullets} onChange={(v) => s({ bullets: v })} rows={5} />
              </>
            )}
          />
        );
      case "education":
        return (
          <ListEditor
            c={c}
            items={r.education}
            onChange={(v) => set("education", v)}
            make={blankSchool}
            addLabel={t.addSchool}
            titleOf={(e, i) => [e.degree, e.school].filter(Boolean).join(", ") || `${t.school} ${i + 1}`}
            render={(e, s) => (
              <>
                <Two>
                  <Input label={t.degree} value={e.degree} onChange={(ev) => s({ degree: ev.target.value })} dir="auto" />
                  <Input label={t.school} value={e.school} onChange={(ev) => s({ school: ev.target.value })} dir="auto" />
                </Two>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input label={t.location} value={e.location} onChange={(ev) => s({ location: ev.target.value })} dir="auto" />
                  <Input label={t.start} value={e.start} onChange={(ev) => s({ start: ev.target.value })} dir="auto" />
                  <Input label={t.end} value={e.end} onChange={(ev) => s({ end: ev.target.value })} dir="auto" />
                </div>
                <Area label={t.details} value={e.details} onChange={(v) => s({ details: v })} rows={2} />
              </>
            )}
          />
        );
      case "skills":
        return (
          <ListEditor
            c={c}
            items={r.skills}
            onChange={(v) => set("skills", v)}
            make={blankSkill}
            addLabel={t.addSkill}
            titleOf={(k, i) => k.group || `${t.skillGroup} ${i + 1}`}
            render={(k, s) => (
              <>
                <Input label={t.skillGroup} value={k.group} onChange={(e) => s({ group: e.target.value })} dir="auto" />
                <Input label={t.skillItems} value={k.items} onChange={(e) => s({ items: e.target.value })} dir="auto" />
              </>
            )}
          />
        );
      case "projects":
        return (
          <ListEditor
            c={c}
            items={r.projects}
            onChange={(v) => set("projects", v)}
            make={blankProject}
            addLabel={t.addProject}
            titleOf={(p, i) => p.name || `${t.project} ${i + 1}`}
            render={(p, s) => (
              <>
                <Two>
                  <Input label={t.projectName} value={p.name} onChange={(e) => s({ name: e.target.value })} dir="auto" />
                  <Input label={t.link} value={p.link} onChange={(e) => s({ link: e.target.value })} dir="ltr" />
                </Two>
                <Area label={t.bullets} hint={t.bulletsHint} value={p.desc} onChange={(v) => s({ desc: v })} rows={3} />
              </>
            )}
          />
        );
      case "languages":
        return <Area label={t.languages} hint={t.languagesHint} value={r.languages} onChange={(v) => set("languages", v)} rows={2} />;
      case "certifications":
        return itemsEditor("certifications");
      case "custom":
        return itemsEditor("custom");
    }
  };

  return (
    <DocShell
      t={t}
      c={c}
      doc={doc}
      fileBase={fileBase}
      title={`${r.name} - ${t.resume}`}
      author={r.name}
      onSave={() => r}
      onLoad={(d) => (isResume(d) ? (setR(normalize(d, example(t))), true) : false)}
      onReset={() => setR(example(t))}
      extraActions={<CopyButton text={resumeText(r, t)} c={c} size="md" />}
      editor={
        <>
          <Section title={t.design} open>
            <TemplatePicker<Template>
              label={t.template}
              value={r.template}
              onChange={(v) => set("template", v)}
              options={(["modern", "classic", "banner", "sidebar", "minimal"] as Template[]).map((v) => ({ value: v, label: t["tpl_" + v] }))}
            />
            <AccentPicker label={t.accent} value={r.accent} onChange={(v) => set("accent", v)} />
            <PaperFont t={t} paper={r.paper} font={r.font} setPaper={(v) => set("paper", v)} setFont={(v) => set("font", v)} />
            {r.template === "sidebar" && <p className="text-xs text-text-tertiary">{t.sidebarHint}</p>}
          </Section>
          <Section title={t.sec_contact} open>
            <Two>
              <Input label={t.fullName} value={r.name} onChange={(e) => set("name", e.target.value)} dir="auto" />
              <Input label={t.jobTitle} value={r.title} onChange={(e) => set("title", e.target.value)} dir="auto" />
              <Input label={t.email} type="email" value={r.email} onChange={(e) => set("email", e.target.value)} dir="ltr" />
              <Input label={t.phone} value={r.phone} onChange={(e) => set("phone", e.target.value)} dir="ltr" />
              <Input label={t.location} value={r.location} onChange={(e) => set("location", e.target.value)} dir="auto" />
              <Input label={t.website} value={r.website} onChange={(e) => set("website", e.target.value)} dir="ltr" />
              <Input label="LinkedIn" value={r.linkedin} onChange={(e) => set("linkedin", e.target.value)} dir="ltr" />
            </Two>
          </Section>
          {r.order.map((id, i) => (
            <Section
              key={id}
              title={heading(id)}
              c={c}
              t={t}
              onUp={i > 0 ? () => move(id, -1) : undefined}
              onDown={i < SECTIONS.length - 1 ? () => move(id, 1) : undefined}
              hidden={r.hidden.includes(id)}
              onToggleHidden={() => toggle(id)}
            >
              <Input label={t.sectionHeading} value={r.headings[id] ?? ""} placeholder={t["sec_" + id]} onChange={(e) => set("headings", { ...r.headings, [id]: e.target.value })} dir="auto" />
              {body(id)}
            </Section>
          ))}
        </>
      }
    />
  );
}
