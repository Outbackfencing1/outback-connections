"use client";

// The form Ali fills in while on the phone. One question per block, in the
// order to ask them, big enough to tap.
import { useState, useTransition } from "react";
import { SKILL_OPTIONS, TRAVEL_OPTIONS } from "@/lib/fencers";
import { MAX_FENCER_PHOTOS } from "@/lib/fencer-confirm";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { confirmFencer, unconfirmFencer } from "./actions";

export type ConfirmDefaults = {
  listing_id: string;
  confirmed_on: string;
  skills: string[];
  base_postcode: string;
  travel_km: number | null;
  work: "yes" | "booked" | "no" | null;
  booked_until: string;
  show_phone: boolean;
  public_phone: string;
  text_ok: boolean;
  text_mobile: string;
  photo_urls: string[];
  notes: string;
  already: boolean;
};

const box = "min-h-12 w-full rounded-lg border border-neutral-400 bg-white px-3 text-base";
const tick =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base has-[:checked]:border-green-700 has-[:checked]:bg-green-50";
const tickBox = "h-5 w-5 shrink-0 accent-green-700";

function Block({ title, say, error, children }: { title: string; say?: string; error?: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
      <legend className="float-left w-full text-lg font-bold text-neutral-900">{title}</legend>
      <div className="clear-both">
        {say && <p className="mt-1 text-base text-neutral-700">Ask: &ldquo;{say}&rdquo;</p>}
        <div className="mt-3">{children}</div>
        {error && (
          <p role="alert" className="mt-2 text-base font-semibold text-red-800">
            {error}
          </p>
        )}
      </div>
    </fieldset>
  );
}

type NewPhoto = { file: File; url: string };

export default function ConfirmForm({ d, today }: { d: ConfirmDefaults; today: string }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [practiceDone, setPracticeDone] = useState(false);
  const [work, setWork] = useState(d.work ?? "");
  const [showPhone, setShowPhone] = useState(d.show_phone);
  const [textOk, setTextOk] = useState(d.text_ok);
  const [kept, setKept] = useState(d.photo_urls);
  const [added, setAdded] = useState<NewPhoto[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [saving, startSaving] = useTransition();
  const photoCount = kept.length + added.length;

  async function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;
    setPreparing(true);
    const small = await Promise.all(files.map(shrinkPhoto));
    setAdded((a) => [...a, ...small.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
    input.value = "";
    setPreparing(false);
  }

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("photos");
    for (const p of added) fd.append("photos", p.file);
    setErrors({});
    startSaving(async () => {
      try {
        const res = await confirmFencer({ errors: {} }, fd);
        // A real save goes back to the list; only problems come back here.
        if (!res) return;
        setErrors(res.errors);
        setPracticeDone(!!res.practice);
      } catch (err) {
        // redirect() after a save travels as an error: let Next handle it.
        if (err && typeof err === "object" && "digest" in err) throw err;
        setErrors({ _: "That didn't go through. Check your connection and try again." });
      }
    });
  }

  const count = Object.keys(errors).length;

  return (
    <>
      <form onSubmit={save} className="mt-6 space-y-4">
        <input type="hidden" name="listing_id" value={d.listing_id} />

        <Block title="1. What fencing do they do?" say="What kinds of fencing do you do?" error={errors.skills}>
          <div className="grid gap-2 sm:grid-cols-2">
            {SKILL_OPTIONS.map((s) => (
              <label key={s.slug} className={tick}>
                <input type="checkbox" name="skills" value={s.slug} defaultChecked={d.skills.includes(s.slug)} className={tickBox} />
                {s.label}
              </label>
            ))}
          </div>
        </Block>

        <Block
          title="2. How far do they travel?"
          say="Where do you work from, and how far will you go for a job?"
          error={errors.base_postcode ?? errors.travel_km}
        >
          <label className="block text-base font-medium">
            Postcode they work from
            <input name="base_postcode" inputMode="numeric" maxLength={4} defaultValue={d.base_postcode} className={`${box} mt-1 max-w-[10rem]`} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="How far they travel">
            {TRAVEL_OPTIONS.map((km) => (
              <label key={km} className={tick}>
                <input type="radio" name="travel_km" value={km} defaultChecked={d.travel_km === km} className={tickBox} />
                {km} km
              </label>
            ))}
          </div>
        </Block>

        <Block title="3. Are they taking jobs?" say="Are you taking on new jobs now?" error={errors.work ?? errors.booked_until}>
          <div className="grid gap-2">
            {[
              ["yes", "Yes, taking jobs now"],
              ["booked", "Booked up until a date"],
              ["no", "Not taking jobs"],
            ].map(([v, label]) => (
              <label key={v} className={tick}>
                <input type="radio" name="work" value={v} checked={work === v} onChange={() => setWork(v)} className={tickBox} />
                {label}
              </label>
            ))}
          </div>
          {work === "booked" && (
            <label className="mt-3 block text-base font-medium">
              Free again from
              <input type="date" name="booked_until" min={today} defaultValue={d.booked_until} className={`${box} mt-1 max-w-[14rem]`} />
            </label>
          )}
        </Block>

        <Block
          title="4. Can farmers see their number?"
          say="Can we show your phone number on the website so farmers can ring you?"
          error={errors.public_phone}
        >
          <label className={tick}>
            <input type="checkbox" name="show_phone" value="yes" checked={showPhone} onChange={(e) => setShowPhone(e.target.checked)} className={tickBox} />
            They said yes, show it
          </label>
          {showPhone && (
            <label className="mt-3 block text-base font-medium">
              Number to show
              <input name="public_phone" type="tel" defaultValue={d.public_phone} className={`${box} mt-1 max-w-xs`} />
            </label>
          )}
        </Block>

        <Block
          title="5. Can we text them jobs?"
          say="When a farmer near you needs a fence, can we text you the job? You can stop any time."
          error={errors.text_mobile}
        >
          <label className={tick}>
            <input type="checkbox" name="text_ok" value="yes" checked={textOk} onChange={(e) => setTextOk(e.target.checked)} className={tickBox} />
            They said yes to job texts
          </label>
          {textOk && (
            <label className="mt-3 block text-base font-medium">
              Mobile for job texts (kept private)
              <input name="text_mobile" type="tel" defaultValue={d.text_mobile} className={`${box} mt-1 max-w-xs`} />
            </label>
          )}
        </Block>

        <Block title="6. Photos of their work" say="Can you send us a few photos of fences you've built?" error={errors.photos}>
          <p className="text-base text-neutral-700">Only photos they sent us. Never copy any from Facebook or a website.</p>
          {photoCount > 0 && (
            <ul className="mt-3 grid grid-cols-3 gap-2">
              {kept.map((url) => (
                <li key={url}>
                  <input type="hidden" name="keep_photo" value={url} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <button type="button" onClick={() => setKept((k) => k.filter((u) => u !== url))} className="min-h-11 w-full text-sm font-semibold text-red-800 underline">
                    Remove
                  </button>
                </li>
              ))}
              {added.map((p) => (
                <li key={p.url}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(p.url);
                      setAdded((a) => a.filter((x) => x !== p));
                    }}
                    className="min-h-11 w-full text-sm font-semibold text-red-800 underline"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {photoCount < MAX_FENCER_PHOTOS && (
            <label className="mt-3 inline-flex min-h-12 cursor-pointer items-center rounded-lg border-2 border-dashed border-neutral-400 bg-white px-4 text-base font-semibold focus-within:border-green-700">
              {preparing ? "Getting photos ready…" : "Add photos"}
              <input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} className="sr-only" />
            </label>
          )}
          {photoCount > 0 && (
            <label className={`${tick} mt-3`}>
              <input type="checkbox" name="photos_ok" value="yes" defaultChecked={d.already && d.photo_urls.length > 0} className={tickBox} />
              They sent us these and are happy for us to show them
            </label>
          )}
        </Block>

        <Block title="7. When did you ring them?" error={errors.confirmed_on}>
          <input type="date" name="confirmed_on" aria-label="Day you rang them" max={today} defaultValue={d.confirmed_on} className={`${box} max-w-[14rem]`} />
          <label className="mt-3 block text-base font-medium">
            Notes for us (never shown)
            <textarea name="notes" rows={2} maxLength={2000} defaultValue={d.notes} className="mt-1 w-full rounded-lg border border-neutral-400 bg-white px-3 py-2 text-base" />
          </label>
          {errors.notes && <p className="mt-2 text-base font-semibold text-red-800">{errors.notes}</p>}
        </Block>

        <div aria-live="polite">
          {count > 0 && (
            <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-base font-semibold text-red-900">
              {errors._ ?? (count === 1 ? "Not saved. One answer above needs fixing." : `Not saved. ${count} answers above need fixing.`)}
            </p>
          )}
          {practiceDone && (
            <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-base font-semibold text-green-900">
              That would save and show them as &ldquo;Confirmed by phone&rdquo;. This is the draft, so nothing was saved.
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={saving || preparing}
          className="min-h-14 w-full rounded-xl bg-green-700 px-6 text-lg font-bold text-white shadow-sm hover:bg-green-800 disabled:bg-neutral-400"
        >
          {saving ? "Saving…" : "Save as confirmed by phone"}
        </button>
      </form>

      {d.already && (
        <details className="mt-8 rounded-xl border border-neutral-200 p-4">
          <summary className="cursor-pointer text-base font-semibold text-neutral-800">Take them off the confirmed list</summary>
          <p className="mt-2 text-base text-neutral-700">
            They go back to the plain list. Their photos, mobile and notes here are deleted, and we stop texting them.
          </p>
          <form action={unconfirmFencer} className="mt-3">
            <input type="hidden" name="listing_id" value={d.listing_id} />
            <button type="submit" className="min-h-12 rounded-lg border border-red-700 px-4 text-base font-semibold text-red-800 hover:bg-red-50">
              Yes, take them off
            </button>
          </form>
        </details>
      )}
    </>
  );
}
