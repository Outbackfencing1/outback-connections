"use client";

// What a fencer, or anyone in another trade, sees when they tap the link in a farmer's text: the job, one
// big button, then a price or a time to ring. No account, no password.
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Choices,
  clearsError,
  CopyText,
  goClass,
  inputClass,
  Label,
  OFFLINE,
  PhotoPicker,
  Problem,
  quietClass,
  AboutBox,
  TravelChoices,
  usePhotos,
  WorkAndSkills,
} from "@/components/fencing/bits";
import { CALL_PARTS, timingPhrase, type JobReply } from "@/lib/fencing-job-intake";
import type { FencerView } from "@/lib/fencing-job-server";
import { capital, finishedText, jobWork, placeOf, plainDay, replyLine, replyText, smsHref, takerText } from "@/lib/job-messages";
import { distanceLabel } from "@/lib/postcode-coords";
import { FENCING_WORK, isFencingWork } from "@/lib/work-types";
import { answerJob, finishJob, saveDetails, setStopped } from "./actions";

type Errors = Record<string, string>;

function ReplyForm({ view, days, onDone }: { view: FencerView; days: string[]; onDone: (r: JobReply, needsCheck: boolean) => void }) {
  const [kind, setKind] = useState<string>(view.reply?.kind ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, start] = useTransition();
  const old = view.reply;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setErrors({});
    start(async () => {
      const res = await answerJob(fd).catch(() => null);
      if (!res) setErrors({ _: OFFLINE });
      else if (res.ok) onDone(res.reply, res.needs_check);
      else setErrors(res.errors);
    });
  }

  return (
    <form onSubmit={submit} onChange={clearsError(errors, setErrors)} noValidate className="mt-5 space-y-5">
      <input type="hidden" name="token" value={view.token} />
      <Choices
        title="Good on you. What suits?"
        name="kind"
        type="radio"
        options={[
          { value: "price", label: "Give a price" },
          { value: "call", label: "Give a time to ring" },
        ]}
        chosen={[kind]}
        onPick={setKind}
        error={errors.kind}
      />
      {kind === "price" && (
        <>
          <div>
            <Label htmlFor="reply-price">Your price</Label>
            <input id="reply-price" name="price" inputMode="decimal" maxLength={20} placeholder="$9,600" defaultValue={old?.kind === "price" ? old.price : ""} aria-describedby="reply-price-problem" className={`${inputClass} max-w-[12rem]`} />
            <Problem id="reply-price-problem">{errors.price}</Problem>
          </div>
          <Choices
            title="Is that for the whole job?"
            name="per"
            type="radio"
            options={[
              { value: "job", label: "Whole job" },
              { value: "metre", label: "A metre" },
            ]}
            chosen={old?.kind === "price" ? [old.per] : []}
            error={errors.per}
            columns="grid-cols-2"
          />
        </>
      )}
      {kind === "call" && (
        <>
          <div>
            <Label htmlFor="reply-day">What day will you ring?</Label>
            <select id="reply-day" name="call_on" defaultValue={old?.kind === "call" && days.includes(old.on) ? old.on : days[0]} aria-describedby="reply-day-problem" className={inputClass}>
              {days.map((d, i) => (
                <option key={d} value={d}>
                  {i === 0 ? "Today" : i === 1 ? "Tomorrow" : plainDay(d)}
                </option>
              ))}
            </select>
            <Problem id="reply-day-problem">{errors.call_on}</Problem>
          </div>
          <Choices
            title="About when?"
            name="call_part"
            type="radio"
            options={CALL_PARTS.map((p) => ({ value: p.slug, label: p.label }))}
            chosen={old?.kind === "call" ? [old.part] : []}
            error={errors.call_part}
            columns="grid-cols-2"
          />
        </>
      )}
      <Problem>{errors._}</Problem>
      {kind && (
        <button type="submit" disabled={busy} className={goClass}>
          {busy ? "Saving…" : "Save my answer"}
        </button>
      )}
    </form>
  );
}

function DetailsForm({ view }: { view: FencerView }) {
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const picker = usePhotos();
  const work = [...new Set([...(view.details?.work_types ?? []), ...(view.words.work ? [view.words.work] : [FENCING_WORK])])];
  const skills = [...new Set([...(view.details?.skills ?? []), ...(view.words.skill ? [view.words.skill] : [])])];

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    picker.photosInto(fd);
    setErrors({});
    start(async () => {
      const res = await saveDetails(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      picker.clear();
      setSaved(true);
    });
  }

  if (saved) {
    return (
      <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-base font-semibold text-green-950">
        Saved. That&apos;s what farmers see on{" "}
        <Link href={`/services/listing/${view.slug}`} className="underline">
          your page
        </Link>
        . Photos go up once we&apos;ve looked at them.
      </p>
    );
  }
  return (
    <form onSubmit={submit} onChange={clearsError(errors, setErrors)} noValidate className="mt-4 space-y-5">
      <input type="hidden" name="token" value={view.token} />
      <WorkAndSkills work={work} skills={skills} errors={errors} />
      <TravelChoices chosen={view.details?.travel_km} error={errors.travel_km} />
      {view.mobile && (
        <label className="flex cursor-pointer items-start gap-3 text-base text-neutral-900">
          <input type="checkbox" name="show_phone" value="yes" defaultChecked={!!view.details?.public_phone} className="mt-0.5 h-6 w-6 shrink-0 accent-green-700" />
          <span>
            Show my number, <strong>{view.mobile}</strong>, on my page so farmers can ring me.
          </span>
        </label>
      )}
      <AboutBox value={view.details?.about} error={errors.about} />
      <PhotoPicker picker={picker} error={errors.photos} />
      <Problem>{errors._}</Problem>
      <button type="submit" disabled={busy || picker.preparing} className={goClass}>
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

function FinishForm({ view, url }: { view: FencerView; url: string }) {
  const [errors, setErrors] = useState<Errors>({});
  const [finished, setFinished] = useState(view.finished);
  const [busy, start] = useTransition();
  const picker = usePhotos();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    picker.photosInto(fd);
    setErrors({});
    start(async () => {
      const res = await finishJob(fd).catch(() => null);
      if (!res) return setErrors({ _: OFFLINE });
      if (!res.ok) return setErrors(res.errors);
      picker.clear();
      setFinished(true);
    });
  }

  return (
    <>
      {finished && (
        <div className="mt-3 rounded-lg bg-green-50 p-3">
          <p role="status" className="text-base font-semibold text-green-950">
            Good work. Send the farmer this, so the job counts for you and moves you up the list:
          </p>
          <p className="my-2 rounded-lg bg-white p-3 text-base [overflow-wrap:anywhere]">{finishedText(url, view.words.work)}</p>
          <CopyText text={finishedText(url)} label="Copy the message" />
        </div>
      )}
      <form onSubmit={submit} noValidate className="mt-4 space-y-4">
        <input type="hidden" name="token" value={view.token} />
        <PhotoPicker picker={picker} error={errors.photos} title={finished ? "Add more photos" : isFencingWork(view.words.work) ? "Photos of the finished fence" : "Photos of the finished job"} />
        <Problem>{errors._}</Problem>
        {(!finished || picker.photos.length > 0) && (
          <button type="submit" disabled={busy || picker.preparing} className={goClass}>
            {busy ? "Saving…" : finished ? "Send the photos" : "It's finished"}
          </button>
        )}
      </form>
    </>
  );
}

const fold = "mt-4 rounded-2xl border border-neutral-300 bg-white p-4";
const foldTitle = "flex min-h-11 cursor-pointer items-center text-lg font-bold text-neutral-900";

export default function FencerJob({ view, url, days }: { view: FencerView; url: string; days: string[] }) {
  const [reply, setReply] = useState(view.reply);
  const [needsCheck, setNeedsCheck] = useState(view.needs_check);
  const [answering, setAnswering] = useState(false);
  const [stopped, setIsStopped] = useState(view.stopped);
  const [problem, setProblem] = useState("");
  const [busy, start] = useTransition();
  const done = useRef<HTMLHeadingElement>(null);
  const fresh = useRef(false);
  const place = placeOf(view.words.postcode);
  const away = distanceLabel(view.distance_km);
  const fence = isFencingWork(view.words.work);
  const farmer = view.farmer;

  useEffect(() => {
    if (!fresh.current || answering) return;
    fresh.current = false;
    done.current?.scrollIntoView({ block: "center" });
    done.current?.focus({ preventScroll: true });
  }, [reply, answering]);

  function toggleStop() {
    const fd = new FormData();
    fd.set("token", view.token);
    fd.set("stop", stopped ? "no" : "yes");
    setProblem("");
    start(async () => {
      const res = await setStopped(fd).catch(() => null);
      if (res?.ok) setIsStopped(!stopped);
      else setProblem(res ? res.errors._ : OFFLINE);
    });
  }

  return (
    <>
      <p className="text-base text-neutral-700">G&apos;day {view.title},</p>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{fence ? "A farmer wants a fence" : "There's a job"} near {place}</h1>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-2xl border border-neutral-300 bg-white p-4 text-lg">
        <dt className="text-neutral-600">What</dt>
        <dd className="font-semibold text-neutral-900">{capital(jobWork(view.words))}</dd>
        {view.words.notes && (
          <>
            <dt className="text-neutral-600">Job</dt>
            <dd className="text-neutral-900 [overflow-wrap:anywhere]">{view.words.notes}</dd>
          </>
        )}
        <dt className="text-neutral-600">Where</dt>
        <dd className="font-semibold text-neutral-900">
          {place}
          {away && <span className="font-normal text-neutral-700">, {away}</span>}
        </dd>
        <dt className="text-neutral-600">When</dt>
        <dd className="font-semibold text-neutral-900">{capital(timingPhrase(view.words.timing))}</dd>
      </dl>

      {!reply && !view.open && <p className="mt-5 text-lg font-semibold text-neutral-900">This job isn&apos;t open any more. Thanks for looking.</p>}

      {farmer && (
        <section className="mt-5 rounded-2xl border-2 border-green-700 bg-green-50 p-4">
          <h2 className="text-xl font-bold text-neutral-900 [overflow-wrap:anywhere]">Ring or text {farmer.name}</h2>
          <a href={smsHref(farmer.mobile.e164, takerText(view.words, view.title))} className={`${goClass} mt-3`}>
            Text {farmer.mobile.display}
          </a>
          <a href={`tel:${farmer.mobile.e164}`} className={`${quietClass} mt-2`}>
            Call {farmer.mobile.display}
          </a>
          <p className="mt-2 text-base text-neutral-800">Their number is for this job only. Then save your price or a time below, so they can rate you when it&apos;s done.</p>
        </section>
      )}

      {!reply && view.open && !answering && (
        <>
          <button type="button" onClick={() => setAnswering(true)} className={`${goClass} mt-5`}>
            I can do it
          </button>
          <p className="mt-2 text-base text-neutral-700">Free, no sign-in. Not for you? You don&apos;t have to do anything.</p>
        </>
      )}

      {answering && (
        <ReplyForm
          view={{ ...view, reply }}
          days={days}
          onDone={(r, check) => {
            fresh.current = true;
            setReply(r);
            setNeedsCheck(check);
            setAnswering(false);
          }}
        />
      )}

      {reply && !answering && (
        <section className="mt-5 rounded-2xl border-2 border-green-700 bg-green-50 p-4">
          <h2 ref={done} tabIndex={-1} className="text-xl font-bold text-neutral-900 outline-none">
            Saved. Now let the farmer know.
          </h2>
          <p className="mt-1 text-base text-neutral-800">Copy this, then paste it under their text.</p>
          <p className="my-3 rounded-lg bg-white p-3 text-base [overflow-wrap:anywhere]">{replyText(view.words, reply)}</p>
          <CopyText text={replyText(view.words, reply)} label="Copy my answer" className={goClass} />
          {view.open && (
            <button type="button" onClick={() => setAnswering(true)} className="mt-2 min-h-11 text-base font-semibold text-neutral-800 underline">
              Change my answer ({replyLine(reply)})
            </button>
          )}
          <p className="mt-2 text-base text-neutral-900">
            {needsCheck ? (
              "We'll have a quick look, then your page shows as confirmed."
            ) : (
              <>
                That confirms{" "}
                <Link href={`/services/listing/${view.slug}`} className="font-semibold text-green-800 underline">
                  your page
                </Link>
                , so farmers near you see you first.
              </>
            )}
          </p>
        </section>
      )}

      {reply && !answering && !needsCheck && (
        <details className={fold}>
          <summary className={foldTitle}>Get more jobs like this</summary>
          <DetailsForm view={view} />
        </details>
      )}
      {reply && !answering && (
        <details className={fold} open={view.finished}>
          <summary className={foldTitle}>Finished the job?</summary>
          <FinishForm view={view} url={url} />
        </details>
      )}

      <div className="mt-10 border-t border-neutral-200 pt-4 text-base text-neutral-700">
        <p>
          {stopped
            ? "You won't be shown to farmers posting jobs."
            : reply
              ? "Had enough work?"
              : "The farmer found you on Outback Connections, a free list of rural contractors. We listed you from public information."}
        </p>
        <button type="button" onClick={toggleStop} disabled={busy} className="min-h-11 font-semibold underline">
          {stopped ? "Show me to farmers again" : "Don't show me to farmers posting jobs"}
        </button>
        <Problem>{problem}</Problem>
      </div>
    </>
  );
}
