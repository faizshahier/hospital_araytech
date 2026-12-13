import { Instrument_Serif, Plus_Jakarta_Sans, Vazirmatn } from "next/font/google";

/** Dari and Pashto. The Arabic subset includes the Pashto letters ښ ځ ړ ډ ږ ڼ. */
export const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-vazirmatn",
  display: "swap",
});

/** English body text (same as the legacy site). */
export const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

/** English accent words in headings. */
export const instrument = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["italic"],
  variable: "--font-instrument",
  display: "swap",
});
