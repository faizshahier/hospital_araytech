"use client";

import { motion } from "framer-motion";
import { GoArrowUpRight } from "react-icons/go";
import { Link } from "@/i18n/navigation";

const MotionLink = motion.create(Link);
// Grows a little on hover, presses in on click (motion handles the size; CSS only fades the colours).
const press = { whileHover: { scale: 1.03 }, whileTap: { scale: 0.96 } };

const variants = {
  dark: { pill: "bg-navy text-white hover:bg-blue", arrow: "bg-white text-navy" },
  white: { pill: "bg-white text-navy hover:bg-lavender-light", arrow: "bg-navy text-white" },
};

interface Props {
  href?: string;
  children: React.ReactNode;
  variant?: keyof typeof variants;
  type?: "button" | "submit";
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
}

/** Pill with an arrow circle (legacy design). `href` for pages, `type="submit"` in forms. */
export function Button({ href, children, variant = "dark", type = "button", className = "", disabled, onClick }: Props) {
  const look = variants[variant];
  const style = `group inline-flex items-center gap-3 rounded-full py-1.5 ps-6 pe-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${look.pill} ${className}`;
  const content = (
    <>
      {children}
      {/* The arrow turns to point forward on hover; mirrored in Dari/Pashto. */}
      <span
        aria-hidden="true"
        className={`grid h-9 w-9 place-items-center rounded-full text-lg transition motion-safe:group-hover:rotate-45 motion-safe:rtl:group-hover:-rotate-45 ${look.arrow}`}
      >
        <GoArrowUpRight className="rtl:-scale-x-100" />
      </span>
    </>
  );

  return href ? (
    <MotionLink href={href} className={style} {...press}>
      {content}
    </MotionLink>
  ) : (
    <motion.button type={type} className={style} disabled={disabled} onClick={onClick} {...press}>
      {content}
    </motion.button>
  );
}
