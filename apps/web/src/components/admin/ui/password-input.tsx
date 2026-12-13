"use client";

import { useTranslations } from "next-intl";
import { forwardRef, useState } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa6";
import { inputClass } from "./field";

/** Password field with an eye button that shows or hides what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">>(function PasswordInput(
  { className = "", ...rest },
  ref,
) {
  const t = useTranslations("auth");
  const [shown, setShown] = useState(false);
  return (
    // Passwords are typed left-to-right in every language, so the field and its button share one direction.
    <div className="relative" dir="ltr">
      <input ref={ref} type={shown ? "text" : "password"} dir="ltr" className={`${inputClass} pe-11 text-start ${className}`} {...rest} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? t("hidePassword") : t("showPassword")}
        aria-pressed={shown}
        aria-controls={rest.id}
        className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-e-[14px] text-muted transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        {shown ? <FaEyeSlash aria-hidden="true" /> : <FaEye aria-hidden="true" />}
      </button>
    </div>
  );
});
