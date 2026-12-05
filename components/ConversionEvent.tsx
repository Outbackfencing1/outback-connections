"use client";
// components/ConversionEvent.tsx
// Rendered on a success page (job posted, contractor signed up). Fires the
// conversion once per reference: a refresh or a back-button revisit of the
// same confirmation doesn't count twice (sessionStorage remembers the
// reference for this tab). Does nothing when no ad tags are on the page;
// see lib/conversions.ts.
import { useEffect } from "react";
import { fireConversion, type ConversionName, type ConversionTargets } from "@/lib/conversions";

export default function ConversionEvent({
  name,
  reference,
  category,
}: {
  name: ConversionName;
  reference: string;
  category?: string;
}) {
  useEffect(() => {
    if (!reference) return;
    const key = `oc_conv_${name}_${reference}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // no storage: fire anyway (worst case a refresh double-counts)
    }
    const w = window as unknown as ConversionTargets;
    fireConversion(name, { reference, category }, { gtag: w.gtag, fbq: w.fbq });
  }, [name, reference, category]);
  return null;
}
