"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { FaEye, FaEyeSlash } from "react-icons/fa6";
import { loginSchema, type LoginInput } from "@arya-hms/shared";
import { useLogin } from "@/lib/api/auth";
import { useRuntimeMessage } from "@/lib/use-message";

const field =
  "mt-1.5 block w-full rounded-xl border border-border bg-background px-4 py-3 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 aria-[invalid=true]:border-danger";

export function LoginForm() {
  const t = useTranslations("auth");
  const message = useRuntimeMessage();
  const locale = useLocale();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
    mode: "onTouched",
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await login.mutateAsync(values);
      // Only follow ?next= inside this locale's admin area (no open redirects).
      const target = next && next.startsWith(`/${locale}/admin`) && !next.startsWith("//") ? next : `/${locale}/admin`;
      router.replace(target);
      router.refresh();
    } catch {
      /* shown below from login.error */
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-8 space-y-5">
      {login.error ? (
        <div role="alert" className="rounded-xl bg-danger-surface px-4 py-3 text-sm text-danger">
          {message(login.error)}
        </div>
      ) : null}

      <div>
        <label htmlFor="email" className="text-sm font-medium">
          {t("email")}
        </label>
        <input
          id="email"
          type="email"
          dir="ltr"
          autoComplete="username"
          inputMode="email"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
          className={`${field} text-start`}
          {...form.register("email")}
        />
        {errors.email ? (
          <p id="email-error" className="mt-1.5 text-sm text-danger">
            {message(errors.email.message)}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor="password" className="text-sm font-medium">
          {t("password")}
        </label>
        {/* Passwords are typed left-to-right in every language, so the field and its button share one direction. */}
        <div className="relative" dir="ltr">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            dir="ltr"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
            className={`${field} pe-12 text-start`}
            {...form.register("password")}
          />
          <button
            type="button"
            onClick={() => setShowPassword((s) => !s)}
            aria-label={showPassword ? t("hidePassword") : t("showPassword")}
            aria-pressed={showPassword}
            className="absolute inset-y-0 end-0 mt-1.5 grid w-12 place-items-center text-muted hover:text-foreground"
          >
            {showPassword ? <FaEyeSlash aria-hidden="true" /> : <FaEye aria-hidden="true" />}
          </button>
        </div>
        {errors.password ? (
          <p id="password-error" className="mt-1.5 text-sm text-danger">
            {message(errors.password.message)}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={login.isPending}
        className="w-full rounded-full bg-foreground px-6 py-3.5 font-semibold text-background shadow-lg shadow-navy/20 transition hover:bg-primary hover:text-primary-foreground disabled:opacity-60"
      >
        {login.isPending ? t("submitting") : t("submit")}
      </button>
    </form>
  );
}
