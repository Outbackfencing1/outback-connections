"use client";

// What their page says they do. Same questions as adding yourself.
import Link from "next/link";
import { useState, useTransition } from "react";
import { AboutBox, clearsError, goClass, OFFLINE, PhotoPicker, Problem, quietClass, TravelChoices, usePhotos, WorkAndSkills } from "@/components/fencing/bits";
import { saveMyDetails } from "./actions";

type Details = { work_types: string[]; skills: string[]; travel_km: number | null; about?: string | null };

export default function MyDetails({ token, postcode, details }: { token: string; postcode: string; details: Details | null }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const picker = usePhotos();
  const clear = clearsError(errors, setErrors);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    picker.photosInto(fd);
    setErrors({});
    setSaved(false);
    start(async () => {
      const res = await saveMyDetails(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      picker.clear();
      setSaved(true);
    });
  }

  return (
    <div className="mt-8 space-y-4">
      <Link href={`/jobs?postcode=${postcode}#jobs-board`} className={quietClass}>
        See jobs near you
      </Link>
      <details className="rounded-2xl border border-neutral-300 bg-white p-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold text-neutral-900">Your skills and photos</summary>
        <form
          onSubmit={submit}
          onChange={(e) => {
            setSaved(false);
            clear(e);
          }}
          noValidate
          className="mt-3 space-y-5"
        >
          <input type="hidden" name="token" value={token} />
          <WorkAndSkills work={details?.work_types ?? []} skills={details?.skills} errors={errors} />
          <TravelChoices chosen={details?.travel_km} error={errors.travel_km} />
          <AboutBox value={details?.about} error={errors.about} />
          <PhotoPicker picker={picker} error={errors.photos} />
          <Problem>{errors._}</Problem>
          <button type="submit" disabled={busy || picker.preparing} className={goClass}>
            {busy ? "Saving…" : "Save"}
          </button>
          {saved && (
            <p role="status" className="text-base font-semibold text-green-800">
              Saved. New photos go up once we&apos;ve looked at them.
            </p>
          )}
        </form>
      </details>
    </div>
  );
}
