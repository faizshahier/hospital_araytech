"use client";

import type { PublicCredential } from "@arya-hms/shared";
import type { Content } from "@/lib/site";
import { Reveal, Stagger, StaggerItem } from "../motion";
import { Tag } from "../tag";

function List({ title, items }: { title: string; items: PublicCredential[] }) {
  return (
    <Reveal className="rounded-3xl bg-white p-7 shadow-[0_10px_40px_-10px_rgba(22,23,92,0.12)] sm:p-10">
      <h3 className="text-lg font-semibold">{title}</h3>
      <Stagger as="ul" className="mt-4">
        {items.map((c) => (
          <StaggerItem as="li" key={c.code} className="flex items-center gap-5 border-b border-navy/10 py-4 last:border-0">
            {/* Codes stay in Latin letters in every language. */}
            <span dir="ltr" className="w-14 shrink-0 font-serif text-xl italic text-blue">
              {c.code}
            </span>
            <span className="text-sm text-gray">{c.title}</span>
          </StaggerItem>
        ))}
      </Stagger>
    </Reveal>
  );
}

/** credentials: tag, title, qualifications, memberships (labels); items come from the credentials table. */
export function Credentials({ content, credentials }: { content: Content; credentials: PublicCredential[] }) {
  return (
    <section className="panel bg-white shadow-sm">
      <Reveal>
        <Tag>{content.tag}</Tag>
        <h2 className="heading mt-6 max-w-xl">{content.title}</h2>
      </Reveal>
      <div className="mt-14 grid gap-6 lg:grid-cols-2">
        <List title={content.qualifications} items={credentials.filter((c) => c.kind === "qualification")} />
        <List title={content.memberships} items={credentials.filter((c) => c.kind === "membership")} />
      </div>
    </section>
  );
}
