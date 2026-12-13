type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-foreground/10 text-foreground",
  success: "bg-success/15 text-success-ink",
  warning: "bg-amber-400/20 text-amber-700 dark:text-amber-300",
  danger: "bg-danger-surface text-danger",
  info: "bg-primary/15 text-primary",
};

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}
