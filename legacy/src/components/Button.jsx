import { Link } from "react-router-dom";
import { GoArrowUpRight } from "react-icons/go";
import { motion } from "framer-motion";

const MotionLink = motion.create(Link);
// Grows a little on hover, presses in on click (Framer Motion handles the size;
// CSS only fades the colours, so the two never fight over the same property)
const press = { whileHover: { scale: 1.03 }, whileTap: { scale: 0.96 } };

const variants = {
  dark: { pill: "bg-navy text-white hover:bg-blue", arrow: "bg-white text-navy" }, // on light backgrounds
  white: { pill: "bg-white text-navy hover:bg-lavender-light", arrow: "bg-navy text-white" }, // on dark backgrounds
};

// Pill with an arrow circle. Use `to` for pages, or `type="submit"` in forms.
export default function Button({ to, children, variant = "dark", type = "button", className = "" }) {
  const look = variants[variant];
  const style = `group inline-flex items-center gap-3 rounded-full py-1.5 ps-6 pe-1.5 text-sm font-medium transition-colors ${look.pill} ${className}`;

  const content = (
    <>
      {children}
      {/* On hover the arrow turns to point forward: → in English; ← in Dari/Pashto, where the
          arrow is mirrored (↖), so it turns the other way (otherwise it would point up ↑).
          motion-safe: people who turn on "reduce motion" don't get the turn. */}
      <span className={`grid h-9 w-9 place-items-center rounded-full text-lg transition motion-safe:group-hover:rotate-45 motion-safe:rtl:group-hover:-rotate-45 ${look.arrow}`}>
        <GoArrowUpRight className="rtl:-scale-x-100" />
      </span>
    </>
  );

  return to ? (
    <MotionLink to={to} className={style} {...press}>{content}</MotionLink>
  ) : (
    <motion.button type={type} className={style} {...press}>{content}</motion.button>
  );
}
