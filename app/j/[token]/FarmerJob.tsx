"use client";

// The farmer's own page, for any kind of work: the best three with a Text (or
// Call) button each, the jobs board, the materials price for a fence, and how it
// went.
import Link from "next/link";
import { useState } from "react";
import { CopyText, countStep, goClass } from "@/components/fencing/bits";
import { confirmedLine, jobsDoneLine, ratingLine, skillLabel } from "@/lib/fencers";
import type { FarmerMatch, FarmerView } from "@/lib/fencing-job-server";
import { postFencingJobHref, postWorkHref } from "@/lib/job-form";
import { capital, jobWork, placeOf, replyLine, smsHref } from "@/lib/job-messages";
import { timingPhrase } from "@/lib/fencing-job-intake";
import { distanceLabel } from "@/lib/postcode-coords";
import { isFencingWork, workLabel } from "@/lib/work-types";
import BoardForm from "./BoardForm";
import MeshPrice from "./MeshPrice";
import OutcomeForm from "./OutcomeForm";

const COUNT = ["", "The best one for this job", "The best two for this job", "The best three for this job"];

function Fencer({ m, token, fence }: { m: FarmerMatch; token: string; fence: boolean }) {
  const [texted, setTexted] = useState(m.texted);
  const c = m.confirmed;
  const away = distanceLabel(m.distance_km);
  const jobs = c ? jobsDoneLine(c.jobs_done) : null;
  const rating = c ? ratingLine(c) : null;
  return (
    <li className={`overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${c ? "border-green-700" : "border-neutral-300"}`}>
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold text-neutral-900 [overflow-wrap:anywhere]">
              <Link href={m.href} className="hover:underline">
                {m.title}
              </Link>
            </h2>
            <p className="text-base text-neutral-700">{[m.town, away].filter(Boolean).join(", ")}</p>
          </div>
          {c?.photo_urls[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.photo_urls[0]} alt="" className="h-16 w-20 shrink-0 rounded-lg object-cover" />
          )}
        </div>
        {c ? (
          <>
            <p className="mt-2 text-sm font-semibold text-green-800">{confirmedLine(c)}</p>
            {jobs && <p className="text-base font-semibold text-neutral-900">{jobs}</p>}
            {rating && <p className="text-base font-semibold text-neutral-900">★ {rating}</p>}
            {fence && c.skills.length > 0 && <p className="text-base text-neutral-800">{c.skills.map(skillLabel).join(", ")}</p>}
            {!fence && c.work_types.length > 0 && <p className="text-base text-neutral-800">{c.work_types.map(workLabel).join(", ")}</p>}
          </>
        ) : (
          <p className="mt-2 text-base text-neutral-700">Not confirmed yet. Listed from public information, so ask if they do this kind of {fence ? "fence" : "work"}.</p>
        )}
        {m.reply && (
          <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-lg font-bold text-green-950">Can do it. {replyLine(m.reply)}.</p>
        )}
        {m.finished && <p className="mt-2 text-base font-semibold text-green-800">They say it&apos;s finished.</p>}
        {m.landline ? (
          <>
            <a
              href={`tel:${m.landline.e164}`}
              onClick={() => countStep({ step: "called", token, rank: m.rank })}
              className={`${goClass} mt-4`}
            >
              Call {m.landline.display}
            </a>
            <p className="mt-2 text-base text-neutral-700">It&apos;s a landline, so a text won&apos;t reach them.</p>
          </>
        ) : m.mobile ? (
          <>
            <a
              href={smsHref(m.mobile.e164, m.text)}
              onClick={() => {
                setTexted(true);
                countStep({ step: "texted", token, rank: m.rank });
              }}
              aria-label={`Text ${m.title}`}
              className={`${goClass} mt-4`}
            >
              {texted ? "Text again" : "Text"}
            </a>
            <details className="mt-1">
              <summary className="flex min-h-11 cursor-pointer items-center text-base text-neutral-700 underline">Not on your phone?</summary>
              <p className="mb-2 text-base text-neutral-900">
                Text <strong>{m.mobile.display}</strong> with this:
              </p>
              <p className="mb-2 rounded-lg bg-neutral-100 p-3 text-base [overflow-wrap:anywhere]">{m.text}</p>
              <CopyText text={m.text} label="Copy the message" />
            </details>
          </>
        ) : (
          <p className="mt-3 text-base text-neutral-700">Their number isn&apos;t available here any more.</p>
        )}
      </div>
    </li>
  );
}

export default function FarmerJob({ view }: { view: FarmerView }) {
  const n = view.matches.length;
  const place = placeOf(view.words.postcode);
  const fence = isFencingWork(view.words.work);
  const canText = view.matches.some((m) => m.mobile);
  const underway = !!view.answer.outcome || view.matches.some((m) => m.reply || m.finished);
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{n > 0 ? COUNT[Math.min(n, 3)] : "Nobody close enough yet"}</h1>
      <p className="mt-1 text-lg text-neutral-700">
        {capital(jobWork(view.words))} near {place}, {timingPhrase(view.words.timing)}.
      </p>
      {view.words.notes && <p className="mt-1 text-base text-neutral-800 [overflow-wrap:anywhere]">&ldquo;{view.words.notes}&rdquo;</p>}
      {n > 0 ? (
        <>
          {canText && (
            <p className="mt-2 text-base text-neutral-800">
              Tap Text and the message is written for you. It goes from your phone, so they&apos;ll have your number.
            </p>
          )}
          <ul className="mt-4 space-y-4">
            {view.matches.map((m) => (
              <Fencer key={m.rank} m={m} token={view.token} fence={fence} />
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-2 text-base text-neutral-800">
          Nobody listed near {place} does this yet. Put it on the jobs board and the ones who can do it will ring you.
        </p>
      )}
      <BoardForm token={view.token} on={view.on_board} open={n === 0} />
      {fence && <MeshPrice token={view.token} metres={view.words.metres} asked={view.materials_asked} />}
      {n > 0 && (
        <details open={underway} className="mt-6 rounded-2xl border border-neutral-300 bg-white p-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold text-neutral-900">Did the job get done?</summary>
          <OutcomeForm token={view.token} fencers={view.matches.map((m) => ({ rank: m.rank, title: m.title, can_rate: m.can_rate }))} metres={view.words.metres} fence={fence} before={view.answer} rating={view.rating} />
        </details>
      )}
      <p className="mt-6 text-base text-neutral-700">
        To get back here on this phone, open{" "}
        <Link href={fence ? postFencingJobHref() : postWorkHref()} className="font-semibold text-green-800 underline">
          {fence ? "Post a fencing job" : "Get a job done"}
        </Link>{" "}
        {canText ? "or tap the link in a text you sent" : "again"}. Job {view.reference}.
      </p>
    </>
  );
}
