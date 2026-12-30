"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import type { CropInput } from "@arya-hms/shared";
import { Select } from "../ui/field";

const ASPECTS = { free: undefined, "16:9": 16 / 9, "4:3": 4 / 3, "1:1": 1, "3:4": 3 / 4 } as const;
type AspectKey = keyof typeof ASPECTS;

/** Crop box over an image. Reports the crop in the image's own pixels (what the API expects). */
export function CropArea({ src, onCrop }: { src: string; onCrop: (crop: CropInput | null) => void }) {
  const t = useTranslations("cms");
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [aspect, setAspect] = useState<AspectKey>("16:9");

  return (
    <div className="space-y-3">
      <div className="relative h-72 overflow-hidden rounded-2xl bg-navy/80 sm:h-96" dir="ltr">
        <Cropper
          image={src}
          crop={crop}
          zoom={zoom}
          aspect={ASPECTS[aspect] ?? 16 / 9}
          objectFit="contain"
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={(_: Area, pixels: Area) =>
            onCrop({
              x: Math.max(0, Math.round(pixels.x)),
              y: Math.max(0, Math.round(pixels.y)),
              width: Math.round(pixels.width),
              height: Math.round(pixels.height),
            })
          }
          restrictPosition
        />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          {t("aspect")}
          <Select value={aspect} onChange={(e) => setAspect(e.target.value as AspectKey)} className="w-28 py-1.5">
            {(Object.keys(ASPECTS) as AspectKey[]).map((k) => (
              <option key={k} value={k}>
                {k === "free" ? t("aspectFree") : k}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-1 items-center gap-2 text-sm">
          {t("zoom")}
          <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="flex-1 accent-[var(--primary)]" />
        </label>
      </div>
    </div>
  );
}
