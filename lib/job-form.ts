// lib/job-form.ts
// Where "post a job" and "add yourself" links point. Both pages check for
// themselves whether the database step has been run: until then the job page
// sends people to the existing request form.
import { FENCING_CATEGORY } from "@/lib/fencers";

export const JOB_FORM_PATH = "/post/fencing-job";
export const ADD_FENCER_PATH = "/post/fencer";
export const REQUEST_FORM_PATH = `/post/service/request?category=${FENCING_CATEGORY}`;

export const postFencingJobHref = (postcode?: string | null): string =>
  postcode ? `${JOB_FORM_PATH}?postcode=${encodeURIComponent(postcode)}` : JOB_FORM_PATH;

export const requestFormHref = (postcode?: string | null): string =>
  postcode ? `${REQUEST_FORM_PATH}&postcode=${encodeURIComponent(postcode)}` : REQUEST_FORM_PATH;
