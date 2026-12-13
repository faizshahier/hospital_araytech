import { RiseTitle } from "./rise-title";

/** Glass panel. `strong` for dialogs/popovers, `subtle` for nested blocks (no extra blur layer). */
export function Card({
  children,
  className = "",
  variant = "default",
  as: Tag = "section",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  variant?: "default" | "strong" | "subtle";
  as?: "section" | "div" | "article" | "aside" | "li";
} & React.HTMLAttributes<HTMLElement>) {
  const look = variant === "strong" ? "glass-strong" : variant === "subtle" ? "glass-subtle" : "glass";
  return (
    <Tag className={`${look} min-w-0 rounded-[22px] p-5 sm:p-6 ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  id,
  level = "h2",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  id?: string;
  level?: "h2" | "h3";
}) {
  const H = level;
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <H id={id} className={level === "h2" ? "text-[15px] font-semibold tracking-[-0.01em]" : "text-sm font-semibold"}>
          {title}
        </H>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Page title row used at the top of every admin screen: a large title that rises in, actions at the end. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <RiseTitle text={title} />
        {description ? <p className="mt-1.5 max-w-2xl text-[14px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
