// lib/job-form.ts
// Where "post a job" and "add yourself" links point. Both pages check for
// themselves whether the database step has been run: until then the job page
// sends people to the existing request form.
import { FENCING_CATEGORY } from "@/lib/fencers";
import { FENCING_WORK } from "@/lib/work-types";

export const JOB_FORM_PATH = "/post/fencing-job";
export const ADD_FENCER_PATH = "/post/fencer";
export const WORK_FORM_PATH = "/post/work";
export const ADD_WORKER_PATH = "/post/worker";
export const REQUEST_FORM_PATH = `/post/service/request?category=${FENCING_CATEGORY}`;

export const postFencingJobHref = (postcode?: string | null): string =>
  postcode ? `${JOB_FORM_PATH}?postcode=${encodeURIComponent(postcode)}` : JOB_FORM_PATH;

/** The short form for any rural work. Fencing keeps its own. */
export function postWorkHref(q: { work?: string | null; postcode?: string | null; for?: string | null } = {}): string {
  const fence = q.work === FENCING_WORK;
  const usp = new URLSearchParams();
  if (q.work && !fence) usp.set("work", q.work);
  if (q.postcode) usp.set("postcode", q.postcode);
  if (q.for) usp.set("for", q.for);
  const path = fence ? JOB_FORM_PATH : WORK_FORM_PATH;
  return usp.size > 0 ? `${path}?${usp}` : path;
}

export const requestFormHref = (postcode?: string | null): string =>
  postcode ? `${REQUEST_FORM_PATH}&postcode=${encodeURIComponent(postcode)}` : REQUEST_FORM_PATH;
