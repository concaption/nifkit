"use client";
// Report sections reused by the inspector tools. Strings come from the tool's `t`
// (the en.json generator adds the shared groups to every tool that uses them).
import { Badge } from "@/components/ui/Badge";
import { formatBytes } from "../kit";
import { pageList, type Attachment, type FontInfo, type ImageInfo, type Report } from "./inspect";
import { DataTable, KeyValues, YesNo } from "./ui";

type T = Record<string, string>;

export function FontTable({ t, fonts }: { t: T; fonts: FontInfo[] }) {
  if (!fonts.length) return <p className="text-sm text-text-secondary">{t.noFonts}</p>;
  return (
    <DataTable
      head={[t.fontName, t.fontType, t.fontEmbedded, t.fontEncoding, t.fontUnicode, t.onPages]}
      rows={fonts.map((f) => [
        <span key="n" className="font-medium">
          {f.name}
          {f.subset && (
            <Badge variant="default" className="ms-2">
              {t.subset}
            </Badge>
          )}
        </span>,
        f.type,
        f.embedded ? <Badge variant="success">{t.embedded}</Badge> : f.standard ? <Badge variant="info">{t.standardFont}</Badge> : <Badge variant="warning">{t.notEmbedded}</Badge>,
        f.encoding || "-",
        <YesNo key="u" v={f.toUnicode} yes={t.yes} no={t.no} />,
        <span key="p" dir="ltr">
          {pageList(f.pages)}
        </span>,
      ])}
    />
  );
}

export const familyLabel = (t: T, f: ImageInfo["family"]) => t[`fam_${f}`] ?? f;

export function ImageTable({ t, images }: { t: T; images: ImageInfo[] }) {
  if (!images.length) return <p className="text-sm text-text-secondary">{t.noImages}</p>;
  return (
    <DataTable
      numeric={[1, 3]}
      head={[t.colorSpace, t.pixels, t.imageFormat, t.bitsPerComponent, t.alpha, t.onPages]}
      rows={images.map((m) => [
        <span key="c">
          {m.colorSpace} <span className="text-xs text-text-tertiary">({familyLabel(t, m.family)})</span>
        </span>,
        <span key="d" dir="ltr">
          {m.width} × {m.height}
        </span>,
        m.format,
        m.bpc || "-",
        <YesNo key="a" v={m.alpha} yes={t.yes} no={t.no} good={false} />,
        <span key="p" dir="ltr">
          {pageList(m.pages)}
        </span>,
      ])}
    />
  );
}

export function AnnotTable({ t, report }: { t: T; report: Report }) {
  if (!report.annotations.length) return <p className="text-sm text-text-secondary">{t.noAnnots}</p>;
  return (
    <DataTable
      numeric={[1]}
      head={[t.annotType, t.count, t.onPages]}
      rows={report.annotations.map((a) => [
        a.type,
        a.count,
        <span key="p" dir="ltr">
          {pageList(a.pages)}
        </span>,
      ])}
    />
  );
}

export function SecurityPanel({ t, report, needsOpenPassword }: { t: T; report: Report; needsOpenPassword: boolean }) {
  const e = report.encryption;
  if (!e) return <KeyValues title={t.security} items={[[t.encrypted, <YesNo key="e" v={false} yes={t.yes} no={t.no} />]]} />;
  const perm = (k: keyof typeof e.perms) => <YesNo key={k} v={e.perms[k]} yes={t.allowed} no={t.blocked} />;
  return (
    <KeyValues
      title={t.security}
      items={[
        [t.encrypted, <YesNo key="e" v yes={t.yes} no={t.no} />],
        [t.algorithm, e.algorithm === "None" ? "-" : `${e.algorithm} ${e.bits}-bit (${e.filter}, V${e.v} R${e.r})`],
        [t.openPassword, needsOpenPassword ? t.required : t.notRequired],
        [t.permPrint, e.perms.print && !e.perms.printHigh ? <Badge key="pl" variant="warning">{t.lowRes}</Badge> : perm("print")],
        [t.permCopy, perm("copy")],
        [t.permModify, perm("modify")],
        [t.permAnnotate, perm("annotate")],
        [t.permFill, perm("fillForms")],
        [t.permAssemble, perm("assemble")],
        [t.permAccess, perm("accessibility")],
      ]}
    />
  );
}

export function AttachmentRows(t: T, list: Attachment[]) {
  return list.map((a) => [a.name, a.mime || "-", formatBytes(a.size), a.modified || "-", a.source === "annotation" ? `${t.pageN} ${a.page}` : t.document]);
}
