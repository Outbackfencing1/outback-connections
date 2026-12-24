"use client";

// components/detail/EnquiryForm.tsx — "Get a quote" or job application form.
// No sign-in. Honest about what happens next: an unclaimed listing is
// forwarded by our team; a claimed one goes straight to the business.
//
// Works without JavaScript: <details> opens the form natively, and the form
// POSTs to /api/enquiries, which saves it and redirects back here with a
// status (see lib/enquiry-fallback.ts). With JavaScript the submit is
// intercepted and sent through the server action instead. Either way the
// farmer's details never go in a URL.
import { useEffect, useRef, useState, useTransition } from "react";
import { submitEnquiry } from "@/app/listings/enquiry-actions";
import { ENQUIRY_ANCHOR, type EnquiryNotice } from "@/lib/enquiry-fallback";

export type EnquiryFormContext =
  | "fencing_service"
  | "general_service"
  | "job_application"
  | "worker_enquiry"
  | "general";

type Props = {
  listingId: string;
  businessName: string;
  claimed: boolean;
  /** The listing's own path, where the no-JS submit returns to. */
  returnTo: string;
  /** Outcome of a no-JS submit, read from the redirect. */
  notice?: EnquiryNotice | null;
  /** Determines whether fencing-specific quick-brief selectors are shown. */
  formContext?: EnquiryFormContext;
  /** Opens the form immediately (e.g. when navigated from a 'Get a quote' card button). */
  defaultOpen?: boolean;
  heading?: string;
  subtext?: string;
  ctaLabel?: string;
  promptLabel?: string;
  postcodeLabel?: string;
  placeholder?: string;
};

type Done = { reference: string; direct: boolean };

const input =
  "mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm";

export default function EnquiryForm({
  listingId,
  businessName,
  claimed,
  returnTo,
  notice,
  formContext = "general",
  defaultOpen = false,
  heading,
  subtext,
  ctaLabel = "Get a quote",
  promptLabel = "What needs doing?",
  postcodeLabel = "Postcode of the job",
  placeholder = "Roughly how much, where, and when. E.g. 2km boundary fence near Cargo, wanting it done before October.",
}: Props) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const submittingRef = useRef(false);
  const submissionKeyRef = useRef("");
  const keyInputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(Boolean(defaultOpen) || notice?.kind === "error");
  const [errors, setErrors] = useState<Record<string, string>>(
    notice?.kind === "error" ? { _: notice.message } : {}
  );
  const [done, setDone] = useState<Done | null>(
    notice?.kind === "sent" ? { reference: notice.reference, direct: notice.direct } : null
  );
  const [pending, start] = useTransition();

  function ensureSubmissionKey(): string {
    if (!submissionKeyRef.current) {
      submissionKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `enq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    if (keyInputRef.current) {
      keyInputRef.current.value = submissionKeyRef.current;
    }
    return submissionKeyRef.current;
  }

  useEffect(() => {
    const targetHash = `#${ENQUIRY_ANCHOR}`;
    if (window.location.hash === targetHash && detailsRef.current) {
      detailsRef.current.open = true;
    }
    function handleHashOrAnchorClick(e: Event) {
      if (e.type === "hashchange" && window.location.hash === targetHash) {
        if (detailsRef.current) detailsRef.current.open = true;
        return;
      }
      const el = (e.target as HTMLElement | null)?.closest?.(`a[href$="${targetHash}"]`);
      if (el && detailsRef.current) {
        detailsRef.current.open = true;
      }
    }
    window.addEventListener("hashchange", handleHashOrAnchorClick);
    document.addEventListener("click", handleHashOrAnchorClick);
    return () => {
      window.removeEventListener("hashchange", handleHashOrAnchorClick);
      document.removeEventListener("click", handleHashOrAnchorClick);
    };
  }, []);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setErrors({});
    const key = ensureSubmissionKey();
    const fd = new FormData(e.currentTarget);
    if (!fd.get("submission_key")) fd.set("submission_key", key);
    start(async () => {
      try {
        const res = await submitEnquiry(fd);
        if (res.ok) setDone(res);
        else setErrors(res.errors);
      } finally {
        submittingRef.current = false;
      }
    });
  }

  if (done) {
    return (
      <div id={ENQUIRY_ANCHOR} role="status" className="rounded-xl border border-green-200 bg-green-50 p-5 text-sm text-green-900">
        <p className="font-semibold">Sent. Reference {done.reference}.</p>
        <p className="mt-2">
          {done.direct
            ? `${businessName} has your details and should reply directly.`
            : `We'll pass this to ${businessName} and let you know if we can't reach them.`}
        </p>
      </div>
    );
  }

  const cardHeading = heading ?? `Need a quote from ${businessName}?`;
  const cardSubtext =
    subtext ??
    (claimed
      ? "Tell them the details and they'll get back to you. No account needed."
      : "Tell us the details and we'll pass it on. No account needed, and your details only go to this listing.");

  return (
    <div id={ENQUIRY_ANCHOR} className="group rounded-xl border border-green-200 bg-white p-5">
      <div className="group-has-[details[open]]:hidden">
        <p className="font-semibold text-neutral-900">{cardHeading}</p>
        <p className="mt-1 text-sm text-neutral-700">{cardSubtext}</p>
      </div>
      <details ref={detailsRef} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="mt-3 inline-block cursor-pointer list-none rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 [&::-webkit-details-marker]:hidden [details[open]>&]:hidden">
          {ctaLabel}
        </summary>
        <form method="post" action="/api/enquiries" onSubmit={onSubmit} noValidate>
          <input type="hidden" name="listing_id" value={listingId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <input ref={keyInputRef} type="hidden" name="submission_key" defaultValue="" />
          {/* Honeypot: hidden from people, filled by bots. */}
          <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", top: "auto", width: 1, height: 1, overflow: "hidden" }}>
            <label>
              Website (leave blank)
              <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
            </label>
          </div>

          <p className="font-semibold text-neutral-900">{cardHeading}</p>
          {errors._ && (
            <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {errors._}
            </p>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-neutral-800">Your name</span>
              <input name="name" type="text" required maxLength={80} className={input} />
              {errors.name && <span className="mt-1 block text-xs text-red-700">{errors.name}</span>}
            </label>
            <label className="block text-sm">
              <span className="font-medium text-neutral-800">{postcodeLabel} (nearest town/postcode only)</span>
              <input name="postcode" type="text" inputMode="numeric" maxLength={4} className={input} placeholder="2800" />
              {errors.postcode && <span className="mt-1 block text-xs text-red-700">{errors.postcode}</span>}
            </label>
            <label className="block text-sm">
              <span className="font-medium text-neutral-800">Phone</span>
              <input name="phone" type="tel" maxLength={20} className={input} />
              {errors.phone && <span className="mt-1 block text-xs text-red-700">{errors.phone}</span>}
            </label>
            <label className="block text-sm">
              <span className="font-medium text-neutral-800">Email</span>
              <input name="email" type="email" maxLength={120} className={input} />
              {errors.email && <span className="mt-1 block text-xs text-red-700">{errors.email}</span>}
            </label>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            🔒{" "}
            {formContext === "job_application" || formContext === "worker_enquiry" ? (
              <>
                <strong>Your details stay private:</strong> Only enter your nearest postcode above. Your contact details go only to {businessName}.
              </>
            ) : (
              <>
                <strong>Exact farm addresses stay private:</strong> Only enter your nearest postcode above. Share your road or property gate address once {businessName} replies.
              </>
            )}
          </p>

          {/* Structured Fencing / Contracting Job Details — ONLY rendered for fencing service listings */}
          {formContext === "fencing_service" && (
            <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-700">
                Fencing job quick-brief (optional — helps contractors quote faster)
              </p>
              <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-medium text-neutral-700">Fence / work type</span>
                  <select name="fence_type" defaultValue="" className={input}>
                    <option value="">Select type (optional)</option>
                    <option value="hinge_joint">Hinge Joint (e.g. 7/90/30, 8/90/30, 8/115/15)</option>
                    <option value="fixed_knot_exclusion">Fixed Knot / Exclusion (e.g. 16/180/15)</option>
                    <option value="plain_barbed_wire">Plain &amp; Barbed Wire</option>
                    <option value="electric_subdivision">Electric / Paddock Subdivision</option>
                    <option value="cattle_sheep_yards">Cattle / Sheep Yards &amp; Gateways</option>
                    <option value="boundary_repairs">Boundary Repairs, Floodgates &amp; Clearing</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-neutral-700">Approximate length</span>
                  <select name="approx_length" defaultValue="" className={input}>
                    <option value="">Select length (optional)</option>
                    <option value="under_500m">Under 500m (Yards, gateways or short repairs)</option>
                    <option value="500m_to_2km">500m – 2 km</option>
                    <option value="2km_to_5km">2 km – 5 km</option>
                    <option value="5km_to_10km">5 km – 10 km</option>
                    <option value="over_10km">10 km+ (Large boundary or exclusion run)</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-neutral-700">Preferred timing</span>
                  <select name="timing" defaultValue="" className={input}>
                    <option value="">Select timing (optional)</option>
                    <option value="urgent_2_weeks">Urgent / Within 2 weeks</option>
                    <option value="within_1_month">Within the next month</option>
                    <option value="within_3_months">Within 1–3 months</option>
                    <option value="flexible_planning">Flexible / Planning ahead for quotes</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-neutral-700">Materials status</span>
                  <select name="materials_status" defaultValue="" className={input}>
                    <option value="">Select materials (optional)</option>
                    <option value="materials_on_farm">Materials on farm (labour &amp; rig only)</option>
                    <option value="contractor_to_supply">Contractor to supply materials &amp; labour</option>
                    <option value="need_materials_quote">Need both contractor &amp; materials quote</option>
                  </select>
                </label>
              </div>

              <label className="mt-2.5 block text-xs">
                <span className="font-medium text-neutral-700">
                  Link to a photo of the fence line, country or gateway (optional)
                </span>
                <input
                  name="photo_url"
                  type="url"
                  maxLength={300}
                  placeholder="https://... (optional photo link)"
                  className={input}
                />
              </label>
            </div>
          )}

          <label className="mt-3 block text-sm">
            <span className="font-medium text-neutral-800">{promptLabel}</span>
            <textarea
              name="message"
              rows={4}
              required
              maxLength={2000}
              className={input}
              placeholder={placeholder}
            />
            {errors.message && <span className="mt-1 block text-xs text-red-700">{errors.message}</span>}
          </label>

          <label className="mt-3 flex items-start gap-2 text-xs text-neutral-700">
            <input type="checkbox" name="consent" className="mt-0.5" />
            <span>
              I&apos;m happy for Outback Connections to pass these details ONLY to {businessName} so they can
              reply. We don&apos;t broadcast your enquiry to other businesses, we may check in once about a week later
              to ask whether they got back to you, and we delete enquiry records after 12 months.
            </span>
          </label>
          {errors.consent && <p className="mt-1 text-xs text-red-700">{errors.consent}</p>}

          <div className="mt-4 flex items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              onClick={() => ensureSubmissionKey()}
              className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-60"
            >
              {pending ? "Sending…" : "Send"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-neutral-700 underline">
              Cancel
            </button>
          </div>
        </form>
      </details>
    </div>
  );
}
