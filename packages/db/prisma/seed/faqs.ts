/**
 * Starter FAQ for the website (Phase 2). General practical questions only — no medical claims.
 * The clinic should review and edit these in the CMS. Safe to run again: it does nothing when FAQs exist.
 */
import type { Locale } from "@arya-hms/shared";
import type { PrismaClient } from "../../src/generated/prisma/client";

const FAQS: Record<Locale, { question: string; answer: string }>[] = [
  {
    en: {
      question: "How do I book an appointment?",
      answer:
        "Use the booking form on this website, or call or WhatsApp the clinic. The clinic will contact you to confirm the time.",
    },
    fa: {
      question: "چگونه نوبت بگیرم؟",
      answer:
        "از فورم نوبت در همین ویبسایت استفاده کنید یا از طریق تلفن یا واتساپ با کلینیک تماس بگیرید. کلینیک برای تأیید وقت با شما تماس می‌گیرد.",
    },
    ps: {
      question: "څنګه نوبت واخلم؟",
      answer:
        "په همدې وېبپاڼه کې د نوبت فورمه وکاروئ، یا له کلینیک سره د تلیفون یا واټساپ له لارې اړیکه ونیسئ. کلینیک به د وخت د تایید لپاره له تاسو سره اړیکه ونیسي.",
    },
  },
  {
    en: {
      question: "What should I bring to my visit?",
      answer: "Bring your previous MRI or CT films and reports, any other medical documents, and a list of the medicines you take.",
    },
    fa: {
      question: "برای معاینه چه چیزهایی با خود بیاورم؟",
      answer: "فلم‌ها و گزارش‌های قبلی MRI یا CT، اسناد طبی دیگر و فهرست دواهایی را که استفاده می‌کنید با خود بیاورید.",
    },
    ps: {
      question: "معاینې ته له ځان سره څه راوړم؟",
      answer: "د MRI یا CT پخواني فلمونه او راپورونه، نور طبي اسناد او د هغو درملو لېست چې کاروئ یې، له ځان سره راوړئ.",
    },
  },
  {
    en: {
      question: "Where is the clinic?",
      answer: "At Rifah Medical Complex in Kabul. The address, map and directions are on the contact page.",
    },
    fa: {
      question: "کلینیک در کجا موقعیت دارد؟",
      answer: "در مجتمع صحی رفاه، کابل. آدرس، نقشه و راهنمای رسیدن را در صفحهٔ تماس ببینید.",
    },
    ps: {
      question: "کلینیک چېرته دی؟",
      answer: "د رفاه روغتیايي مجتمع، کابل کې. پته، نقشه او د رسېدو لارښود د اړیکې په پاڼه کې وګورئ.",
    },
  },
  {
    en: {
      question: "What should I do in an emergency?",
      answer: "Do not wait for an appointment. Go straight to the emergency department of the nearest hospital.",
    },
    fa: {
      question: "در حالت عاجل چه کنم؟",
      answer: "منتظر نوبت نمانید. فوراً به بخش عاجل نزدیک‌ترین شفاخانه مراجعه کنید.",
    },
    ps: {
      question: "په بیړني حالت کې څه وکړم؟",
      answer: "د نوبت انتظار مه کوئ. سمدستي د نږدې روغتون بیړنۍ برخې ته ورشئ.",
    },
  },
];

export async function ensureFaqs(prisma: PrismaClient, clinicId: string): Promise<number> {
  if ((await prisma.faq.count({ where: { clinicId } })) > 0) return 0;
  const now = new Date();
  for (const [i, faq] of FAQS.entries()) {
    await prisma.faq.create({
      data: {
        clinicId,
        sortOrder: i,
        state: "published",
        publishedAt: now,
        translations: {
          create: (Object.keys(faq) as Locale[]).map((locale) => ({
            clinicId,
            locale,
            question: faq[locale].question,
            answer: faq[locale].answer,
            published: faq[locale],
          })),
        },
      },
    });
  }
  return FAQS.length;
}
