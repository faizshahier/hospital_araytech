/** String enums shared by the database, API and web. Values are stable codes; labels live in translations. */
const values = <const T extends readonly string[]>(...v: T) => v;

export const SEX = values("male", "female", "other");
export type Sex = (typeof SEX)[number];

export const PERSON_TITLE = values("mr", "ms", "mrs", "master", "miss", "dr");
export type PersonTitle = (typeof PERSON_TITLE)[number];

/** S/o, D/o, W/o, C/o on printed documents. */
export const GUARDIAN_RELATION = values("son_of", "daughter_of", "wife_of", "care_of");
export type GuardianRelation = (typeof GUARDIAN_RELATION)[number];

export const APPOINTMENT_STATUS = values(
  "scheduled",
  "confirmed",
  "checked_in",
  "completed",
  "cancelled",
  "no_show",
);
export type AppointmentStatus = (typeof APPOINTMENT_STATUS)[number];

export const APPOINTMENT_REQUEST_STATUS = values("pending", "confirmed", "rejected");
export type AppointmentRequestStatus = (typeof APPOINTMENT_REQUEST_STATUS)[number];

export const DOSAGE_FORM = values(
  "TAB",
  "CAP",
  "SYP",
  "SUSP",
  "INJ",
  "DROP",
  "CREAM",
  "OINT",
  "GEL",
  "INHALER",
  "SACHET",
  "SUPP",
);
export type DosageForm = (typeof DOSAGE_FORM)[number];

export const FREQUENCY = values("OD", "BID", "TID", "QID", "HS", "SOS", "STAT", "WEEKLY");
export type Frequency = (typeof FREQUENCY)[number];

export const ROUTE = values(
  "ORAL",
  "IV",
  "IM",
  "SC",
  "TOPICAL",
  "INHALED",
  "SUBLINGUAL",
  "RECTAL",
  "OPHTHALMIC",
  "OTIC",
  "NASAL",
);
export type Route = (typeof ROUTE)[number];

export const DURATION_UNIT = values("days", "weeks", "months");
export type DurationUnit = (typeof DURATION_UNIT)[number];

export const PAYMENT_METHOD = values("cash", "card", "bank_transfer", "mobile_money", "other");
export type PaymentMethod = (typeof PAYMENT_METHOD)[number];

export const INVOICE_STATUS = values("draft", "issued", "partially_paid", "paid", "void");
export type InvoiceStatus = (typeof INVOICE_STATUS)[number];

export const PUBLISH_STATE = values("draft", "published", "archived");
export type PublishState = (typeof PUBLISH_STATE)[number];

/** Modules switched on per clinic (clinic_modules). lab … patient_portal are future modules, not built yet. */
export const CLINIC_MODULE = values(
  "cms",
  "appointments",
  "medical",
  "billing",
  "reports",
  "lab",
  "pharmacy",
  "inventory",
  "insurance",
  "patient_portal",
);
export type ClinicModule = (typeof CLINIC_MODULE)[number];

export const NOTIFICATION_CHANNEL = values("in_app", "sms", "whatsapp", "email");
export type NotificationChannelKind = (typeof NOTIFICATION_CHANNEL)[number];

/** Sequential document numbers per clinic (reset yearly where the kind says so). */
export const SEQUENCE_KIND = values("patient_code", "visit_no", "receipt_no", "invoice_no", "appointment_request_no");
export type SequenceKind = (typeof SEQUENCE_KIND)[number];

export const DIGIT_STYLE = values("latin", "persian");
export type DigitStyle = (typeof DIGIT_STYLE)[number];

export const TEMPERATURE_UNIT = values("C", "F");
export type TemperatureUnit = (typeof TEMPERATURE_UNIT)[number];

export const THEME = values("light", "dark", "system");
export type Theme = (typeof THEME)[number];
