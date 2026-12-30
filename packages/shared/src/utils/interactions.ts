import { drugText, type CheckedMedicine } from "./allergy";

/**
 * A short starter list of well-known serious drug interactions, matched on medicine and generic names. It is a safety net,
 * NOT a complete interaction database: no warning does not mean two medicines are safe together. The hospital's
 * pharmacist should review the list, and a licensed source should replace it when one is available.
 */
export const INTERACTION_RISK = ["bleeding", "low_pressure", "toxicity", "muscle", "potassium", "serotonin", "breathing", "heart", "less_effect"] as const;
export type InteractionRisk = (typeof INTERACTION_RISK)[number];

export interface InteractingMedicine extends CheckedMedicine {
  dosageForm?: string;
}
export interface Interaction {
  /** Name of the other medicine. */
  with: string;
  risk: InteractionRisk;
}

const re = (names: string) => new RegExp(`\\b(${names})\\b`);

const NSAID = re(
  "aspirin|acetylsalicylic|disprin|ibuprofen|brufen|diclofenac|voltaren|voltral|naproxen|ketorolac|ketoprofen|indomethacin|meloxicam|piroxicam|mefenamic|ponstan|celecoxib|etoricoxib|aceclofenac",
);
const COTRIMOXAZOLE = re("co ?trimoxazole|sulfamethoxazole|septrin|bactrim");
const MACROLIDE = re("clarithromycin|erythromycin|klacid|erythrocin");
const RAAS = re("\\w+pril|\\w+sartan");
const SSRI = re("fluoxetine|sertraline|paroxetine|citalopram|escitalopram|fluvoxamine|venlafaxine|duloxetine");
const WARFARIN = re("warfarin|coumadin");

const RULES: [RegExp, RegExp, InteractionRisk][] = [
  [re("warfarin|coumadin|rivaroxaban|apixaban|dabigatran|enoxaparin|clexane|heparin"), NSAID, "bleeding"],
  [NSAID, NSAID, "bleeding"],
  [WARFARIN, re("metronidazole|flagyl|fluconazole|miconazole|amiodarone"), "bleeding"],
  [WARFARIN, COTRIMOXAZOLE, "bleeding"],
  [WARFARIN, MACROLIDE, "bleeding"],
  [re("nitroglycerin|glyceryl trinitrate|gtn|angised|isosorbide"), re("\\w+afil|viagra|cialis"), "low_pressure"],
  [re("tizanidine"), re("ciprofloxacin|cipro|fluvoxamine"), "low_pressure"],
  [re("simvastatin|atorvastatin|lovastatin"), MACROLIDE, "muscle"],
  [re("simvastatin|atorvastatin|lovastatin"), re("itraconazole|ketoconazole"), "muscle"],
  [re("methotrexate"), NSAID, "toxicity"],
  [re("methotrexate"), COTRIMOXAZOLE, "toxicity"],
  [re("digoxin|lanoxin"), re("clarithromycin|erythromycin|amiodarone|verapamil"), "toxicity"],
  [re("lithium"), NSAID, "toxicity"],
  [re("lithium"), RAAS, "toxicity"],
  [re("lithium"), re("\\w+thiazide|indapamide"), "toxicity"],
  [re("azathioprine|mercaptopurine"), re("allopurinol|febuxostat"), "toxicity"],
  [re("colchicine|carbamazepine|tegretol"), MACROLIDE, "toxicity"],
  [RAAS, re("spironolactone|aldactone|eplerenone|amiloride|triamterene|potassium chloride"), "potassium"],
  [re("tramadol|pethidine|linezolid"), SSRI, "serotonin"],
  [re("linezolid"), re("tramadol|pethidine"), "serotonin"],
  [re("morphine|tramadol|codeine|pethidine|fentanyl|oxycodone|buprenorphine"), re("\\w+azepam|midazolam|alprazolam|triazolam"), "breathing"],
  [re("\\w+olol"), re("verapamil|diltiazem"), "heart"],
  [re("clopidogrel|plavix"), re("omeprazole|esomeprazole"), "less_effect"],
  [re("valpro\\w+|epilim|depakine"), re("\\w+penem"), "less_effect"],
  [re("rifampicin|rifampin"), re("warfarin|coumadin|levonorgestrel|ethinylestradiol|ethinyl estradiol|desogestrel"), "less_effect"],
];

/** Creams, gels and drops hardly reach the blood. */
const TOPICAL = new Set(["CREAM", "OINT", "GEL", "DROP"]);

/** Known serious interactions of a medicine with the other medicines the patient gets. */
export function findInteractions(medicine: InteractingMedicine, others: readonly InteractingMedicine[]): Interaction[] {
  if (TOPICAL.has(medicine.dosageForm ?? "")) return [];
  const a = drugText(medicine);
  const found = new Map<string, Interaction>();
  for (const other of others) {
    if (TOPICAL.has(other.dosageForm ?? "")) continue;
    const b = drugText(other);
    // The same medicine on two lines (morning and night dose) is not an interaction with itself.
    if (a === b || (medicine.genericName && other.genericName && medicine.genericName.trim().toLowerCase() === other.genericName.trim().toLowerCase())) continue;
    const rule = RULES.find(([x, y]) => (x.test(a) && y.test(b)) || (x.test(b) && y.test(a)));
    if (rule) found.set(other.name, { with: other.name, risk: rule[2] });
  }
  return [...found.values()];
}
