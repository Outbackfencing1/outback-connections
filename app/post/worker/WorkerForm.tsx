"use client";

// Adding yourself: what you do, where, and a mobile. No account. It ends on
// their own private page, with their calendar and details.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AboutBox,
  clearsError,
  goClass,
  inputClass,
  Label,
  OFFLINE,
  PhotoPicker,
  Problem,
  TravelChoices,
  Trap,
  usePhotos,
  WorkAndSkills,
} from "@/components/fencing/bits";
import { addWorker } from "./actions";

export default function WorkerForm({ work = [] }: { work?: string[] }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [leaving, setLeaving] = useState(false);
  const [busy, start] = useTransition();
  const picker = usePhotos();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    picker.photosInto(fd);
    setErrors({});
    start(async () => {
      const res = await addWorker(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      setLeaving(true);
      router.push(res.href);
    });
  }

  const count = Object.keys(errors).filter((k) => k !== "_").length;
  return (
    <form onSubmit={submit} onChange={clearsError(errors, setErrors)} noValidate className="relative space-y-6">
      <WorkAndSkills work={work} errors={errors} />
      <div>
        <Label htmlFor="fencer-postcode">Postcode you work from</Label>
        <input id="fencer-postcode" name="postcode" inputMode="numeric" autoComplete="postal-code" maxLength={4} aria-describedby="postcode-problem" className={`${inputClass} max-w-[10rem]`} />
        <Problem id="postcode-problem">{errors.postcode}</Problem>
      </div>
      <TravelChoices error={errors.travel_km} />
      <AboutBox error={errors.about} />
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
          <span>Show my number on the site so farmers can ring or text me about work.</span>
        </label>
        <Problem>{errors.consent}</Problem>
      </div>
      <Trap />
      <div>
        <Problem>{errors._ ?? (count > 1 ? `${count} answers above need fixing.` : count === 1 ? "One answer above needs fixing." : undefined)}</Problem>
        <button type="submit" disabled={busy || leaving || picker.preparing} className={`${goClass} mt-2`}>
          {busy || leaving ? "Sending…" : "Add me"}
        </button>
      </div>
    </form>
  );
}
