// Things that are the same in every language: phone, photos, icons, short codes.
// All words are in src/i18n/en.js (English), fa.js (Dari) and ps.js (Pashto).
import { FaBrain, FaUserInjured, FaBone, FaMicrochip, FaUserDoctor, FaHeartPulse } from "react-icons/fa6";

export const contact = {
  phone: "+93 78 765 4751",
  whatsapp: "93787654751",
  facebook: "", // put the Facebook page link here (the icon shows once it is set)
};

// Photos from Unsplash (free to use, Unsplash License — https://unsplash.com/license).
// These are general medical photos, NOT photos of the clinic's own doctor. Replace them with real photos of
// the doctor and the clinic when you have them: put the files in /public and write e.g. "/doctor.jpg".
// If a photo cannot load, a soft placeholder is shown instead.
// Direct image links (images.unsplash.com) load much faster than the unsplash.com/photos/…/download
// links, which redirect first. The page each photo came from is in the comment.
const unsplash = (photo, width = 1200) => `https://images.unsplash.com/photo-${photo}?auto=format&fit=crop&q=80&w=${width}`;

export const photos = {
  hero: unsplash("1776104501583-3c83f2adfc3d", 1400), // unsplash.com/photos/L2R8hKBXFak — neurosurgeon during an endoscopic spine procedure — U.S. Navy Medicine
  about: unsplash("1758691462668-046fd85ceac9"), // unsplash.com/photos/Wl3hAbxMF80 — doctor examining a brain scan on a tablet — Vitaly Gariev
  clinic: unsplash("1758691463110-697a814b2033", 800), // unsplash.com/photos/AB0r9z7eRYg — two doctors examining a brain MRI — Vitaly Gariev
  booking: unsplash("1758691462353-36b215702253"), // unsplash.com/photos/X_tBkG0U9yM — doctor showing a patient brain scans — Vitaly Gariev
  surgery: unsplash("1770836037220-8848299e6b42"), // unsplash.com/photos/-NJvNctChC8 — surgeons in an operating room — Alexander Mass
};

// Pages: `key` points to the menu word in the language files (nav.home, nav.about ...)
export const links = [
  { key: "home", to: "/" },
  { key: "about", to: "/about" },
  { key: "services", to: "/services" },
  { key: "contact", to: "/contact" },
];

// Icons, in the same order as the lists in the language files
export const serviceIcons = [FaBrain, FaUserInjured, FaBone, FaMicrochip];
export const reasonIcons = [FaUserDoctor, FaMicrochip, FaHeartPulse];

// Short codes stay in English letters in every language
export const qualificationCodes = ["MBBS", "MD", "RMP", "MCPS", "FCPS"];
export const membershipCodes = ["CPSP", "AANS", "WFNS", "PSN"];

// Add real patient reviews here (with the patient's permission).
// The "Patient stories" section only appears when this list is not empty.
// Example: { text: "Thank you for ...", name: "Ahmad K." }
export const testimonials = [];
