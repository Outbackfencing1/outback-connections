"use client";
// components/posting/QuickJobForm.tsx
// The no-account job form: first name, mobile, postcode, what the job is.
// Email and photos are optional. Built for a phone in a paddock: big inputs,
// the right keyboards (tel / numeric / email), autocomplete hints, one
// column, one button. Works without JavaScript (plain form post to the
// server action); with JavaScript, photos are shrunk in the browser first.
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { Utm } from "@/lib/utm";
import UtmFields from "./UtmFields";
import TurnstileWidget from "./TurnstileWidget";
import { QUICK_DESCRIPTION_MIN, QUICK_PHOTO_MAX } from "@/lib/guest-post";
import { shrinkPhoto } from "@/lib/shrink-photo";

export type QuickPostState = {
  errors: Record<string, string>;
  values: Record<string, string>;
};

type Props = {
  action: (state: QuickPostState, formData: FormData) => Promise<QuickPostState>;
  kind: "service_request" | "job";
  /** categories.slug, e.g. "fencing-contractor" */
  category: string;
  utm: Utm;
  turnstileSiteKey: string | null;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  submitLabel: string;
};

const INPUT =
  "mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-3 text-base shadow-sm focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30";

export default function QuickJobForm({
  action,
  kind,
  category,
  utm,
  turnstileSiteKey,
  descriptionLabel,
  descriptionPlaceholder,
  submitLabel,
}: Props) {
  const [state, formAction, actionPending] = useActionState(action, { errors: {}, values: {} });
  const [shrinking, startShrink] = useTransition();
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const startedRef = useRef<HTMLInputElement>(null);
  const errors = state.errors;
  const v = (k: string) => state.values[k] ?? "";
  const pending = actionPending || shrinking;

  // Time trap: set when the page is interactive (no JS = no trap).
  useEffect(() => {
    if (startedRef.current && !startedRef.current.value) startedRef.current.value = String(Date.now());
  }, []);

  // Move focus to the first problem so a screen reader / thumb lands on it,
  // and scroll it to the middle of the screen: a plain focus() can leave the
  // field and its message under the sticky header on a phone.
  useEffect(() => {
    const first = Object.keys(errors).find((k) => k !== "_");
    const el = document.getElementById(first ? `q-${first}` : "q-form-error");
    if (!el) return;
    if (first) el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  }, [errors]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    const form = e.currentTarget;
    const input = form.elements.namedItem("photos") as HTMLInputElement | null;
    const files = Array.from(input?.files ?? []);
    if (files.length === 0) return; // let the form post as is
    e.preventDefault();
    const fd = new FormData(form);
    fd.delete("photos");
    startShrink(async () => {
      for (const f of files.slice(0, QUICK_PHOTO_MAX)) fd.append("photos", await shrinkPhoto(f));
      formAction(fd);
    });
  }

  function onPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const n = e.currentTarget.files?.length ?? 0;
    setPhotoNote(
      n === 0 ? null : n > QUICK_PHOTO_MAX ? `Only the first ${QUICK_PHOTO_MAX} photos will be added.` : `${n} photo${n === 1 ? "" : "s"} ready.`
    );
  }

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate className="space-y-5" aria-describedby={errors._ ? "q-form-error" : undefined}>
      {errors._ && (
        <div id="q-form-error" role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {errors._}
        </div>
      )}

      {/* Honeypot: hidden from people and screen readers */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
        <label>
          Website (leave blank)
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="category" value={category} />
      <input type="hidden" name="started" ref={startedRef} defaultValue="" />
      <UtmFields initial={utm} />

      <QField id="description" label={descriptionLabel} error={errors.description}>
        <textarea
          id="q-description"
          name="description"
          required
          minLength={QUICK_DESCRIPTION_MIN}
          maxLength={2000}
          rows={4}
          defaultValue={v("description")}
          placeholder={descriptionPlaceholder}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? "q-description-error" : undefined}
          className={INPUT}
        />
      </QField>

      <QField id="postcode" label="Postcode of the job" error={errors.postcode}>
        <input
          id="q-postcode"
          name="postcode"
          inputMode="numeric"
          autoComplete="postal-code"
          pattern="[0-9]{4}"
          maxLength={4}
          required
          defaultValue={v("postcode")}
          placeholder="2850"
          aria-invalid={errors.postcode ? true : undefined}
          aria-describedby={errors.postcode ? "q-postcode-error" : undefined}
          className={`${INPUT} max-w-[9rem]`}
        />
      </QField>

      <QField id="name" label="Your first name" error={errors.name}>
        <input
          id="q-name"
          name="name"
          type="text"
          autoComplete="given-name"
          autoCapitalize="words"
          maxLength={60}
          required
          defaultValue={v("name")}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "q-name-error" : undefined}
          className={INPUT}
        />
      </QField>

      <QField id="mobile" label="Mobile" hint="Contractors call or text this number." error={errors.mobile}>
        <input
          id="q-mobile"
          name="mobile"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          required
          defaultValue={v("mobile")}
          placeholder="0412 345 678"
          aria-invalid={errors.mobile ? true : undefined}
          aria-describedby={errors.mobile ? "q-mobile-error" : "q-mobile-hint"}
          className={INPUT}
        />
      </QField>

      <QField
        id="email"
        label="Email (optional)"
        hint="For a copy of your job and a link to manage it. Not shown on the listing."
        error={errors.email}
        optional
      >
        <input
          id="q-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={255}
          defaultValue={v("email")}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "q-email-error" : "q-email-hint"}
          className={INPUT}
        />
      </QField>

      <QField id="photos" label={`Photos (optional, up to ${QUICK_PHOTO_MAX})`} error={errors.photos} optional>
        <input
          id="q-photos"
          name="photos"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          onChange={onPhotos}
          className="mt-1 block w-full text-sm text-neutral-700 file:mr-3 file:rounded-lg file:border-0 file:bg-neutral-100 file:px-4 file:py-3 file:text-sm file:font-semibold file:text-neutral-800"
        />
        {photoNote && <p className="mt-1 text-xs text-neutral-600">{photoNote}</p>}
      </QField>

      <TurnstileWidget siteKey={turnstileSiteKey} action={kind === "job" ? "quick_job" : "quick_request"} />

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-emerald-700 px-5 py-4 text-lg font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
      >
        {pending ? "Posting…" : submitLabel}
      </button>

      <p className="text-xs leading-relaxed text-neutral-600">
        Free. No account, no fees. Your job goes up straight away. Your first name, postcode and job details are public;
        your mobile is shown only to signed-in contractors. We never sell your details. By posting you agree to the{" "}
        <a href="/terms" className="underline">
          terms
        </a>{" "}
        and{" "}
        <a href="/privacy" className="underline">
          privacy policy
        </a>
        .
      </p>
    </form>
  );
}

function QField({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={`q-${id}`} className="block text-base font-medium text-neutral-900">
        {label}
        {!optional && <span className="sr-only"> (required)</span>}
      </label>
      {hint && (
        <p id={`q-${id}-hint`} className="mt-0.5 text-sm text-neutral-600">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`q-${id}-error`} className="mt-1 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
