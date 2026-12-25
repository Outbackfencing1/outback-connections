"use client";

// Small shared pieces for the fencing forms: big targets, plain warnings, a
// copy button and the photo picker. All work one-handed on a phone.
import { useRef, useState } from "react";
import { SKILL_OPTIONS, TRAVEL_OPTIONS } from "@/lib/fencers";
import { ABOUT_MAX, MAX_FENCER_PHOTOS } from "@/lib/fencing-job-intake";
import { FENCING_WORK, WORK_TYPES } from "@/lib/work-types";
import { shrinkPhoto } from "@/lib/shrink-photo";

export const inputClass = "mt-1 block min-h-14 w-full rounded-xl border border-neutral-400 bg-white px-4 text-xl";
export const goClass =
  "flex min-h-14 w-full items-center justify-center rounded-xl bg-green-700 px-6 text-lg font-bold text-white shadow-sm hover:bg-green-800 disabled:bg-neutral-400";
export const quietClass =
  "flex min-h-12 w-full items-center justify-center rounded-xl border border-neutral-400 bg-white px-5 text-base font-semibold text-neutral-900 hover:border-green-700 disabled:text-neutral-500";
export const OFFLINE = "That didn't go through. Check your signal and try again.";

export function Problem({ id, children }: { id?: string; children?: string }) {
  return children ? (
    <p id={id} role="alert" className="mt-2 text-base font-semibold text-red-800">
      {children}
    </p>
  ) : null;
}

export function Label({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-lg font-bold text-neutral-900">
      {children}
    </label>
  );
}

const tick =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 border-neutral-300 bg-white px-4 text-lg has-[:checked]:border-green-700 has-[:checked]:bg-green-50 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-green-700";

/** A question answered by tapping one or more big boxes. */
export function Choices({
  title,
  name,
  type,
  options,
  chosen,
  onPick,
  error,
  columns = "sm:grid-cols-2",
}: {
  title: string;
  name: string;
  type: "radio" | "checkbox";
  options: readonly { value: string; label: string }[];
  chosen?: readonly string[];
  onPick?: (value: string) => void;
  error?: string;
  columns?: string;
}) {
  return (
    <fieldset aria-describedby={error ? `${name}-problem` : undefined}>
      <legend className="text-lg font-bold text-neutral-900">{title}</legend>
      <div className={`mt-2 grid gap-2 ${columns}`}>
        {options.map((o) => (
          <label key={o.value} className={tick}>
            <input
              type={type}
              name={name}
              value={o.value}
              defaultChecked={chosen?.includes(o.value)}
              onChange={onPick ? () => onPick(o.value) : undefined}
              className="h-5 w-5 shrink-0 accent-green-700"
            />
            {o.label}
          </label>
        ))}
      </div>
      <Problem id={`${name}-problem`}>{error}</Problem>
    </fieldset>
  );
}

export const SkillChoices = ({ chosen, error }: { chosen?: readonly string[]; error?: string }) => (
  <Choices
    title="What fencing do you do?"
    name="skills"
    type="checkbox"
    options={SKILL_OPTIONS.map((s) => ({ value: s.slug, label: s.label }))}
    chosen={chosen}
    error={error}
  />
);

/** Every kind of work they do, then the kinds of fence if fencing is one. */
export function WorkAndSkills({ work, skills, errors }: { work: readonly string[]; skills?: readonly string[]; errors: Record<string, string> }) {
  const [picked, setPicked] = useState<readonly string[]>(work);
  return (
    <>
      <Choices
        title="What work do you do?"
        name="work"
        type="checkbox"
        options={WORK_TYPES.map((w) => ({ value: w.slug, label: w.label }))}
        chosen={work}
        onPick={(v) => setPicked((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v]))}
        error={errors.work}
      />
      {picked.includes(FENCING_WORK) && <SkillChoices chosen={skills} error={errors.skills} />}
    </>
  );
}

export const AboutBox = ({ value, error }: { value?: string | null; error?: string }) => (
  <div>
    <Label htmlFor="about">
      Tickets, gear or experience <span className="font-normal text-neutral-600">(you can skip this)</span>
    </Label>
    <textarea
      id="about"
      name="about"
      rows={3}
      maxLength={ABOUT_MAX}
      defaultValue={value ?? ""}
      placeholder="Own ute and dogs, HR licence, ten years on headers."
      aria-describedby="about-problem"
      className={`${inputClass} py-3`}
    />
    <Problem id="about-problem">{error}</Problem>
  </div>
);

export const TravelChoices = ({ chosen, error }: { chosen?: number | null; error?: string }) => (
  <Choices
    title="How far will you go for a job?"
    name="travel_km"
    type="radio"
    options={TRAVEL_OPTIONS.map((km) => ({ value: String(km), label: `${km} km` }))}
    chosen={chosen ? [String(chosen)] : []}
    error={error}
    columns="grid-cols-2 sm:grid-cols-3"
  />
);

export function CopyText({ text, label, className = quietClass }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            // Some in-app browsers block copying: show the words to hold and copy.
            setShow(true);
          }
        }}
      >
        <span aria-live="polite">{copied ? "Copied ✓" : label}</span>
      </button>
      {show && (
        <p className="mt-2 select-all rounded-lg border border-neutral-300 bg-white p-3 text-base [overflow-wrap:anywhere]">{text}</p>
      )}
    </>
  );
}

type Picked = { file: File; url: string };

/** Photos chosen so far. Shrunk on the phone; sent with the form by \`photosInto\`. */
export function usePhotos() {
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [preparing, setPreparing] = useState(false);
  const busy = useRef(false);

  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    if (files.length === 0 || busy.current) return;
    busy.current = true;
    setPreparing(true);
    const small = await Promise.all(files.slice(0, MAX_FENCER_PHOTOS).map(shrinkPhoto));
    setPhotos((p) => [...p, ...small.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, MAX_FENCER_PHOTOS));
    input.value = "";
    busy.current = false;
    setPreparing(false);
  }
  function remove(p: Picked) {
    URL.revokeObjectURL(p.url);
    setPhotos((all) => all.filter((x) => x !== p));
  }
  return {
    photos,
    preparing,
    add,
    remove,
    clear: () => setPhotos([]),
    photosInto(fd: FormData) {
      fd.delete("photos");
      for (const p of photos) fd.append("photos", p.file);
    },
  };
}

export function PhotoPicker({ picker, error, title = "Photos of your work" }: { picker: ReturnType<typeof usePhotos>; error?: string; title?: string }) {
  return (
    <fieldset>
      <legend className="text-lg font-bold text-neutral-900">
        {title} <span className="font-normal text-neutral-600">(you can skip this)</span>
      </legend>
      {picker.photos.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {picker.photos.map((p, i) => (
            <li key={p.url}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => picker.remove(p)}
                aria-label={`Remove photo ${i + 1}`}
                className="min-h-11 w-full text-sm font-semibold text-red-800 underline"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {picker.photos.length < MAX_FENCER_PHOTOS && (
        <label className="mt-2 flex min-h-14 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-neutral-400 bg-white px-4 text-lg font-semibold focus-within:border-green-700">
          {picker.preparing ? "Getting photos ready…" : "Add photos"}
          <input
            type="file"
            name="photos"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={picker.preparing}
            onChange={picker.add}
            className="sr-only"
          />
        </label>
      )}
      <p className="mt-1 text-base text-neutral-700">Only your own work. We look at each one before it goes up.</p>
      <Problem>{error}</Problem>
    </fieldset>
  );
}

/** Bots fill this in. People never see it. */
export function Trap() {
  return (
    <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
      <label>
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

/** Counts a step without holding anyone up, even as another app opens. */
export function countStep(step: { step: "started" } | { step: "texted" | "called"; token: string; rank: number }) {
  const body = JSON.stringify(step);
  try {
    if (navigator.sendBeacon?.("/api/fencing-job/step", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // Fall through to fetch.
  }
  void fetch("/api/fencing-job/step", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}

/** A warning goes as soon as that answer is changed. */
export function clearsError(errors: Record<string, string>, set: (e: Record<string, string>) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLInputElement).name;
    if (!errors[name]) return;
    const { [name]: _gone, ...rest } = errors;
    void _gone;
    set(rest);
  };
}
