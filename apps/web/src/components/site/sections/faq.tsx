import type { PublicFaq } from "@arya-hms/shared";
import { Tag } from "../tag";

/**
 * Frequently asked questions. Native <details> works without JavaScript and with the keyboard.
 * The FAQPage JSON-LD is added by the page that renders this section.
 */
export function Faq({ faqs, tag, title }: { faqs: PublicFaq[]; tag: string; title: string }) {
  if (!faqs.length) return null;
  return (
    <section className="panel" aria-labelledby="faq-heading">
      <Tag>{tag}</Tag>
      <h2 id="faq-heading" className="heading mt-6 max-w-xl">
        {title}
      </h2>
      <div className="mt-10 divide-y divide-navy/10 rounded-3xl bg-white px-6 shadow-sm sm:px-10">
        {faqs.map((f) => (
          <details key={f.id} className="group py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-medium marker:content-none [&::-webkit-details-marker]:hidden">
              {f.question}
              <span
                aria-hidden="true"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-lavender-light text-blue transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="mt-3 max-w-3xl leading-relaxed text-gray">{f.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function faqJsonLd(faqs: PublicFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };
}
