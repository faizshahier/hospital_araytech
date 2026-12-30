"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { FaCircleCheck, FaWhatsapp } from "react-icons/fa6";
import {
  LOCALE_INFO,
  appointmentRequestSchema,
  formatDigits,
  type AppointmentRequestCreated,
  type Locale,
  type PublicDoctor,
  type PublicMedia,
  type PublicSlot,
} from "@arya-hms/shared";
import { api, unwrap } from "@/lib/api/client";
import { weekdayOfIso } from "@/lib/calendar";
import { useRuntimeMessage } from "@/lib/use-message";
import type { Content } from "@/lib/site";
import { Button } from "../button";
import { CalendarPicker } from "../calendar-picker";
import { Reveal, ease } from "../motion";
import { Photo } from "../photo";
import { Tag } from "../tag";

const line =
  "mt-1 w-full border-b border-navy/15 bg-transparent py-2.5 outline-none focus:border-blue aria-[invalid=true]:border-red-500";

/** Preferred times offered in the form (clinic time). */
const TIMES = Array.from({ length: 17 }, (_, i) => {
  const minutes = 8 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

interface Props {
  /** booking: tag, title, name, phone, nameHint, phoneHint, date, time, reason, notes, note, reasons[], message{…} */
  content: Content;
  whatsapp: string;
  photo?: PublicMedia;
  /** Doctors shown on the website; those that take online bookings can be chosen. */
  doctors?: PublicDoctor[];
}

/** Form fields as typed (all strings); the shared schema validates and normalizes them (phone → E.164, digits → Latin). */
interface FormValues {
  fullName: string;
  phone: string;
  preferredDate: string;
  preferredTime: string;
  doctorId: string;
  serviceId: string;
  reasonIndex: string;
  notes: string;
  company: string;
  locale: Locale;
}

/**
 * Booking request form. Sends the request to the clinic system (an appointment request reception confirms);
 * "Open in WhatsApp" stays as a secondary option with a prefilled message. No automated messages are sent.
 */
export function Booking({ content, whatsapp, photo, doctors = [] }: Props) {
  const t = useTranslations("booking");
  const message = useRuntimeMessage();
  const locale = useLocale() as Locale;
  const rtl = LOCALE_INFO[locale].dir === "rtl";
  const digits = locale === "en" ? "latin" : "persian";
  const reasons = (content.reasons ?? []) as string[];
  const mountedAt = useRef(0);
  const [created, setCreated] = useState<AppointmentRequestCreated | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  const form = useForm<FormValues>({
    resolver: zodResolver(appointmentRequestSchema) as never,
    defaultValues: { fullName: "", phone: "", preferredDate: "", preferredTime: "", doctorId: "", serviceId: "", reasonIndex: "0", notes: "", company: "", locale },
    mode: "onTouched",
  });
  const { errors, isSubmitting } = form.formState;

  // ── Doctor, service and free times ──
  const bookable = useMemo(() => doctors.filter((d) => d.onlineBooking), [doctors]);
  const [doctorId, serviceId, date, time] = useWatch({ control: form.control, name: ["doctorId", "serviceId", "preferredDate", "preferredTime"] });
  const doctor = bookable.find((d) => d.id === doctorId) ?? null;
  const services = useMemo(() => {
    if (doctor) return doctor.services;
    const all = new Map<string, PublicDoctor["services"][number]>();
    for (const d of bookable) for (const sv of d.services) all.set(sv.id, sv);
    return [...all.values()];
  }, [doctor, bookable]);
  const worksOn = (d: PublicDoctor, iso: string) => d.schedule.some((b) => b.weekday === weekdayOfIso(iso));

  // Free times of the chosen doctor on the chosen day. `undefined` while loading, `null` if it failed.
  const [reload, setReload] = useState(0);
  const slotKey = doctor && date ? `${doctor.id}|${date}|${serviceId}|${reload}` : null;
  const [slotResult, setSlotResult] = useState<{ key: string; slots: PublicSlot[] | null }>({ key: "", slots: null });
  useEffect(() => {
    if (!slotKey) return;
    const [id, day, service] = slotKey.split("|") as [string, string, string];
    let live = true;
    const query = new URLSearchParams({ date: day, ...(service ? { serviceId: service } : {}) });
    fetch(`/api/v1/public/doctors/${id}/slots?${query}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ data: PublicSlot[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((b) => live && setSlotResult({ key: slotKey, slots: b.data }))
      .catch(() => live && setSlotResult({ key: slotKey, slots: null }));
    return () => {
      live = false;
    };
  }, [slotKey]);
  const slots = slotKey && slotResult.key === slotKey ? slotResult.slots : undefined;

  // "Book with this doctor" links open the form with ?doctor=<slug>.
  const preselected = useRef(false);
  useEffect(() => {
    if (preselected.current) return;
    preselected.current = true;
    const slug = new URLSearchParams(window.location.search).get("doctor");
    const found = slug ? bookable.find((d) => d.slug === slug) : undefined;
    if (found) form.setValue("doctorId", found.id);
  }, [bookable, form]);

  const onDoctor = (id: string) => {
    const next = bookable.find((d) => d.id === id);
    form.setValue("preferredTime", "");
    if (next && serviceId && !next.services.some((sv) => sv.id === serviceId)) form.setValue("serviceId", "");
    if (next && date && !worksOn(next, date)) form.setValue("preferredDate", "");
  };

  const waText = () => {
    const values = form.getValues();
    return [
      content.message?.title,
      created?.requestNo ? `${t("requestNumber")}: ${created.requestNo}` : null,
      `${content.message?.name}: ${values.fullName?.trim()}`,
      `${content.message?.phone}: ${values.phone?.trim()}`,
      doctor ? `${t("doctor")}: ${doctor.name}` : null,
      values.serviceId ? `${t("service")}: ${services.find((sv) => sv.id === values.serviceId)?.name ?? ""}` : null,
      values.preferredDate || values.preferredTime ? `${content.message?.date}: ${[values.preferredDate, values.preferredTime].filter(Boolean).join(" ")}` : null,
      `${content.message?.reason}: ${reasons[Number(values.reasonIndex)] ?? ""}`,
      values.notes?.trim() || null,
    ]
      .filter(Boolean)
      .join("\n");
  };
  const waHref = () => `https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(waText())}`;

  const submit = async (data: FormValues) => {
    setSubmitError(null);
    try {
      const body = {
        fullName: data.fullName,
        phone: data.phone,
        preferredDate: data.preferredDate || undefined,
        preferredTime: data.preferredTime || undefined,
        doctorId: form.getValues("doctorId") || undefined,
        serviceId: form.getValues("serviceId") || undefined,
        reason: reasons[Number(form.getValues("reasonIndex"))],
        notes: data.notes || undefined,
        locale,
        company: form.getValues("company"),
        elapsedMs: Date.now() - mountedAt.current,
      };
      const result = await unwrap<AppointmentRequestCreated>(
        api.POST("/api/v1/public/appointment-requests", { body: body as never }),
      );
      setCreated(result);
      // Bring the confirmation into view and announce it.
      requestAnimationFrame(() => successRef.current?.focus());
    } catch (err) {
      setSubmitError(err);
      // The time may have just been taken by someone else: show the current free times again.
      if (doctor) {
        form.setValue("preferredTime", "");
        setReload((n) => n + 1);
      }
    }
  };

  const fieldError = (name: keyof FormValues, hint?: string) => {
    const err = errors[name];
    if (!err) return null;
    return (
      <p id={`${name}-error`} className="mt-1.5 text-xs text-red-600">
        {name === "phone" && hint ? hint : message(err.message, "validation.invalid")}
      </p>
    );
  };

  return (
    <section id="booking" className="panel grid scroll-mt-24 gap-14 bg-white bg-gradient-to-br from-white from-60% to-lavender shadow-sm lg:grid-cols-2">
      <motion.div
        initial={{ opacity: 0, x: rtl ? 30 : -30 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true, amount: "some" }}
        transition={{ duration: 0.7, ease }}
      >
        <Tag>{content.tag}</Tag>
        <h2 className="heading mt-6">{content.title}</h2>

        {created ? (
          <div ref={successRef} tabIndex={-1} role="status" className="mt-10 scroll-mt-28 rounded-3xl bg-white p-7 shadow-xl shadow-navy/5 outline-none">
            <FaCircleCheck aria-hidden="true" className="text-3xl text-blue" />
            <p className="mt-4 text-xl font-semibold">{t("successTitle")}</p>
            {created.requestNo ? (
              <p className="mt-3 text-sm text-gray">
                {t("requestNumber")}:{" "}
                <b dir="ltr" className="font-mono text-base text-navy">
                  {created.requestNo}
                </b>
              </p>
            ) : null}
            <p className="mt-3 text-sm leading-relaxed text-gray">{t("successText")}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {whatsapp ? (
                <a
                  href={waHref()}
                  onClick={(e) => (e.currentTarget.href = waHref())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border border-navy/15 px-5 py-2.5 text-sm font-semibold transition hover:border-blue hover:text-blue"
                >
                  <FaWhatsapp aria-hidden="true" /> {t("whatsapp")}
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setCreated(null);
                  form.reset();
                  mountedAt.current = Date.now();
                }}
                className="rounded-full px-5 py-2.5 text-sm font-semibold text-gray hover:text-navy"
              >
                {t("another")}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void form.handleSubmit(submit)(e)} noValidate>
            {submitError ? (
              <p role="alert" className="mt-8 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {message(submitError)}
              </p>
            ) : null}

            <div className="mt-10 grid gap-x-8 gap-y-6 text-sm text-gray sm:grid-cols-2">
              <div>
                <label htmlFor="fullName">
                  {content.name} <span aria-hidden="true" className="text-red-500">*</span>
                </label>
                <input
                  id="fullName"
                  autoComplete="name"
                  maxLength={80}
                  aria-required="true"
                  aria-invalid={!!errors.fullName}
                  aria-describedby={errors.fullName ? "fullName-error" : undefined}
                  className={`${line} text-navy`}
                  {...form.register("fullName")}
                />
                {fieldError("fullName")}
              </div>
              <div>
                <label htmlFor="phone">
                  {content.phone} <span aria-hidden="true" className="text-red-500">*</span>
                </label>
                <input
                  id="phone"
                  type="tel"
                  dir="ltr"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={25}
                  aria-required="true"
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? "phone-error" : undefined}
                  className={`${line} text-start text-navy`}
                  {...form.register("phone")}
                />
                {fieldError("phone", content.phoneHint)}
              </div>
              {bookable.length ? (
                <div>
                  <label htmlFor="doctorId">{t("doctor")}</label>
                  <select id="doctorId" className={`${line} text-navy`} {...form.register("doctorId", { onChange: (e) => onDoctor(e.target.value) })}>
                    <option value="">{t("anyDoctor")}</option>
                    {bookable.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.specialties[0] ? ` · ${d.specialties[0]}` : ""}
                      </option>
                    ))}
                  </select>
                  {doctor?.title ? <p className="mt-1.5 text-xs">{doctor.title}</p> : null}
                </div>
              ) : null}
              {services.length ? (
                <div>
                  <label htmlFor="serviceId">{t("service")}</label>
                  <select id="serviceId" className={`${line} text-navy`} {...form.register("serviceId", { onChange: () => form.setValue("preferredTime", "") })}>
                    <option value="">{t("anyService")}</option>
                    {services.map((sv) => (
                      <option key={sv.id} value={sv.id}>
                        {sv.name}
                      </option>
                    ))}
                  </select>
                  {serviceId ? <p className="mt-1.5 text-xs">{services.find((sv) => sv.id === serviceId)?.description}</p> : null}
                </div>
              ) : null}
              <div>
                <span id="preferredDate-label">{content.date}</span>
                <Controller
                  control={form.control}
                  name="preferredDate"
                  render={({ field }) => (
                    <CalendarPicker
                      id="preferredDate"
                      value={field.value ?? ""}
                      onChange={(iso) => {
                        field.onChange(iso);
                        field.onBlur();
                        if (doctor) form.setValue("preferredTime", "");
                      }}
                      maxDaysAhead={doctor ? 60 : 180}
                      isDisabled={doctor ? (iso) => !worksOn(doctor, iso) : undefined}
                      invalid={!!errors.preferredDate}
                      describedBy={`preferredDate-label${errors.preferredDate ? " preferredDate-error" : ""}`}
                    />
                  )}
                />
                {fieldError("preferredDate")}
              </div>
              {doctor ? (
                <div>
                  <span id="preferredTime-label">{content.time}</span>
                  {!date ? (
                    <p className="mt-3 text-xs">{t("chooseDayFirst")}</p>
                  ) : slots === undefined ? (
                    <p className="mt-3 text-xs" role="status">
                      {t("loadingTimes")}
                    </p>
                  ) : slots === null ? (
                    <p className="mt-3 text-xs text-red-600">
                      {t("timesError")}{" "}
                      <button type="button" className="font-semibold underline" onClick={() => setReload((n) => n + 1)}>
                        {t("retry")}
                      </button>
                    </p>
                  ) : slots.length === 0 ? (
                    <p className="mt-3 text-xs">{t("noFreeTimes")}</p>
                  ) : (
                    <div role="radiogroup" aria-labelledby="preferredTime-label" className="mt-2 flex flex-wrap gap-2">
                      {slots.map((sl) => (
                        <button
                          key={sl.startsAt}
                          type="button"
                          role="radio"
                          aria-checked={time === sl.time}
                          onClick={() => form.setValue("preferredTime", time === sl.time ? "" : sl.time)}
                          className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                            time === sl.time ? "bg-blue text-white" : "bg-lavender-light text-navy hover:bg-lavender"
                          }`}
                        >
                          {formatDigits(sl.time, digits)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label htmlFor="preferredTime">{content.time}</label>
                  <select id="preferredTime" className={`${line} text-navy`} {...form.register("preferredTime")}>
                    <option value="">{t("anyTime")}</option>
                    {TIMES.map((tm) => (
                      <option key={tm} value={tm}>
                        {formatDigits(tm, digits)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label htmlFor="reasonIndex">{content.reason}</label>
                <select id="reasonIndex" className={`${line} text-navy`} {...form.register("reasonIndex")}>
                  {reasons.map((r, i) => (
                    <option key={r} value={i}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="notes">{content.notes}</label>
                <textarea
                  id="notes"
                  rows={2}
                  maxLength={500}
                  aria-invalid={!!errors.notes}
                  className={`${line} text-navy`}
                  {...form.register("notes")}
                />
                {fieldError("notes")}
              </div>
              {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
              <div aria-hidden="true" className="absolute -start-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="company">Company</label>
                <input id="company" tabIndex={-1} autoComplete="off" {...form.register("company")} />
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? t("sending") : t("submit")}
              </Button>
              {whatsapp ? (
                <a
                  href={waHref()}
                  onClick={(e) => (e.currentTarget.href = waHref())}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-gray underline-offset-4 hover:text-blue hover:underline"
                >
                  <FaWhatsapp aria-hidden="true" /> {t("whatsapp")}
                </a>
              ) : null}
            </div>
            <p className="mt-4 text-xs text-gray">{content.note}</p>
          </form>
        )}
      </motion.div>

      <Reveal delay={0.15}>
        <Photo media={photo} className="h-full min-h-80 rounded-3xl" />
      </Reveal>
    </section>
  );
}
