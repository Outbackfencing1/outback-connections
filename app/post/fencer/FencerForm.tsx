"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  clearsError,
  goClass,
  inputClass,
  Label,
  OFFLINE,
  PhotoPicker,
  Problem,
  SkillChoices,
  TravelChoices,
  Trap,
  usePhotos,
} from "@/components/fencing/bits";
import { addFencer } from "./actions";

export default function FencerForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [busy, start] = useTransition();
  const picker = usePhotos();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!done) return;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [done]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    picker.photosInto(fd);
    setErrors({});
    start(async () => {
      const res = await addFencer(fd).catch(() => null);
      if (!res) setErrors({ _: OFFLINE });
      else if (res.ok) setDone(true);
      else setErrors(res.errors);
    });
  }

  if (done) {
    return (
      <section className="rounded-2xl border-2 border-green-700 bg-green-50 p-5">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold text-neutral-900 outline-none">
          Thanks, you&apos;re in.
        </h2>
        <p className="mt-2 text-base text-neutral-900">
          We&apos;ll have a quick look, then you&apos;re on the list with the confirmed fencers. When a farmer
          picks you, the text comes from their own phone.
        </p>
      </section>
    );
  }

  const count = Object.keys(errors).filter((k) => k !== "_").length;
  return (
    <form onSubmit={submit} onChange={clearsError(errors, setErrors)} noValidate className="relative space-y-6">
      <SkillChoices error={errors.skills} />
      <div>
        <Label htmlFor="fencer-postcode">Postcode you work from</Label>
        <input id="fencer-postcode" name="postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} aria-describedby="postcode-problem" className={`${inputClass} max-w-[10rem]`} />
        <Problem id="postcode-problem">{errors.postcode}</Problem>
      </div>
      <TravelChoices error={errors.travel_km} />
      <PhotoPicker picker={picker} error={errors.photos} />
      <div>
        <Label htmlFor="fencer-name">Your name or business name</Label>
        <input id="fencer-name" name="name" autoComplete="organization" maxLength={80} aria-describedby="name-problem" className={inputClass} />
        <Problem id="name-problem">{errors.name}</Problem>
      </div>
      <div>
        <Label htmlFor="fencer-mobile">Your mobile</Label>
        <input id="fencer-mobile" name="mobile" type="tel" autoComplete="tel" maxLength={20} aria-describedby="mobile-problem" className={inputClass} />
        <Problem id="mobile-problem">{errors.mobile}</Problem>
      </div>
      <div>
        <label className="flex cursor-pointer items-start gap-3 text-base text-neutral-900">
          <input type="checkbox" name="consent" value="yes" className="mt-0.5 h-6 w-6 shrink-0 accent-green-700" />
          <span>Show my number on the site so farmers can ring or text me about fencing.</span>
        </label>
        <Problem>{errors.consent}</Problem>
      </div>
      <Trap />
      <div>
        <Problem>{errors._ ?? (count > 1 ? `${count} answers above need fixing.` : count === 1 ? "One answer above needs fixing." : undefined)}</Problem>
        <button type="submit" disabled={busy || picker.preparing} className={`${goClass} mt-2`}>
          {busy ? "Sending…" : "Add me"}
        </button>
      </div>
    </form>
  );
}
