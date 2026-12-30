/**
 * Name-based allergy check: compares what is written in a patient's allergies with a medicine's name and generic
 * name. It knows the drug families below and exact names; it is a safety net, NOT a clinical drug database: a brand
 * name without a generic name in the catalog, or a cross-reaction between families, is not detected.
 */

/** Lowercase words only: "Co-Amoxiclav 625MG" → "co amoxiclav mg". */
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[^\p{L}]+/gu, " ")
    .trim();

/** Each family: how it (or a member) appears in Latin script, and in Dari/Pashto in the allergy text. */
const FAMILIES: { latin: RegExp; local?: RegExp }[] = [
  {
    latin: /\b(pen+i?c+il+in\w*|\w+cil+in|(co ?)?amoxiclav|augmentin|amoxil|tazocin|unasyn)\b/,
    local: /پ[نی]+\s?سی?لین|سیلین/,
  },
  { latin: /\b(cephalosporins?|cef\w+|ceph\w+|rocephin|keflex)\b/, local: /سفالوسپورین|سفتریاکسون|سفیکسیم|سفالکسین|سفازولین|سفوروکسیم/ },
  {
    latin: /\b(sul(f|ph)a|sul(f|ph)a drugs?|sul(f|ph)onamides?|sul(f|ph)a(meth|diazine|salazine|doxine|cetamide)\w*|co ?trimoxazole|septrin|bactrim|fansidar)\b/,
    local: /سولفا|سلفا|کوتریموکسازول/,
  },
  {
    latin:
      /\b(nsaids?|aspirin|acetylsalicylic|disprin|ibuprofen|brufen|diclofenac|voltaren|voltral|naproxen|ketorolac|ketoprofen|indomethacin|meloxicam|piroxicam|mefenamic|ponstan|celecoxib|etoricoxib|aceclofenac)\b/,
    local: /[اآ]سپ[ی]?رین|بروفن|دیکلوفناک/,
  },
  { latin: /\b(macrolides?|\w+thromycin|erythrocin|zithromax|klacid)\b/, local: /[اآ]ر[ی]?ترومایسین|[اآ]زیترومایسین/ },
  { latin: /\b((fluoro)?quinolones?|\w+floxacin|cipro)\b/, local: /سیپروفلوکساسین|لووفلوکساسین/ },
  { latin: /\b(tetracyclines?|\w+cycline)\b/, local: /تتراسا?یکلین|داکسی\s?سا?یکلین/ },
  { latin: /\b(paracetamol|acetaminophen|panadol|tylenol)\b/, local: /پاراستامول|پنادول/ },
];

/** Words that say nothing about which drug is meant. */
const NOISE = new Set(
  "allergy allergic allergies drug drugs medicine medicines tablet tablets syrup injection cream drops acid sodium potassium calcium hydrochloride sulfate sulphate known none forte plus with and from".split(" "),
);
const words = (s: string) => s.split(" ").filter((w) => w.length >= 4 && !NOISE.has(w));

export interface CheckedMedicine {
  name: string;
  genericName?: string | null;
}

/** Medicine and generic name as plain lowercase words. */
export const drugText = (m: CheckedMedicine) => normalize(`${m.name} ${m.genericName ?? ""}`);

/** The recorded allergens a medicine matches (empty when none is recognised). */
export function matchingAllergens(medicine: CheckedMedicine, allergens: readonly string[]): string[] {
  const drug = drugText(medicine);
  const drugWords = new Set(words(drug));
  return allergens.filter((raw) => {
    const allergen = normalize(raw);
    if (words(allergen).some((w) => drugWords.has(w))) return true;
    return FAMILIES.some((f) => (f.latin.test(allergen) || !!f.local?.test(allergen)) && f.latin.test(drug));
  });
}
