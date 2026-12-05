import { ChevronDown } from "@/components/icons";

export type QA = { q: string; a: string };

/** Accessible accordion (native details/summary) plus FAQPage structured data. */
export default function Faq({ title, items, id = "faq" }: { title: string; items: QA[]; id?: string }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })),
  };
  return (
    <section className="pt-14" aria-labelledby={id}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <h2 id={id} className="mb-4 text-lg font-semibold text-text-primary">
        {title}
      </h2>
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card">
        {items.map((x, i) => (
          <details key={i} className="faq group/faq" name={id}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15px] font-medium text-text-primary transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              {x.q}
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-text-tertiary transition-transform duration-200 group-open/faq:rotate-180" />
            </summary>
            <div className="faq-body px-5 pb-5 text-[14px] leading-6 text-text-secondary">{x.a}</div>
          </details>
        ))}
      </div>
    </section>
  );
}
