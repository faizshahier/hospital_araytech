"use client";

import { useState } from "react";
import { ApiError } from "@/lib/api/client";
import { useRuntimeMessage } from "@/lib/use-message";

/** Turns an API validation error into translated messages per field path ("phone", "newPatient.nameLatin"…). */
export function useFieldErrors() {
  const message = useRuntimeMessage();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return {
    errors,
    formError,
    clear: () => {
      setErrors({});
      setFormError(null);
    },
    /** Returns true when the error was shown on fields. */
    take: (err: unknown) => {
      const details = err instanceof ApiError && Array.isArray(err.details) ? (err.details as { path?: string; message?: string }[]) : [];
      const byPath = Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path!, message(d.message, "validation.invalid")]));
      setErrors(byPath);
      setFormError(Object.keys(byPath).length ? null : message(err));
      return Object.keys(byPath).length > 0;
    },
  };
}
