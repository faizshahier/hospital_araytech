import { createElement } from "react";
import type { IconType } from "react-icons";
import {
  FaBone,
  FaBrain,
  FaHeartPulse,
  FaMicrochip,
  FaStethoscope,
  FaUserDoctor,
  FaUserInjured,
} from "react-icons/fa6";

/** Icon names stored in the CMS (services_public.icon, section data) → icon components. */
const ICONS: Record<string, IconType> = {
  brain: FaBrain,
  "user-injured": FaUserInjured,
  bone: FaBone,
  microchip: FaMicrochip,
  "user-doctor": FaUserDoctor,
  "heart-pulse": FaHeartPulse,
  stethoscope: FaStethoscope,
};

/** Decorative icon chosen by its CMS name (falls back to a stethoscope). */
export function CmsIcon({ name, className }: { name: string | null | undefined; className?: string }) {
  return createElement((name && ICONS[name]) || FaStethoscope, { className, "aria-hidden": true });
}
