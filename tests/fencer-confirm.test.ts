import { describe, expect, it } from "vitest";
import { checkConfirm, displayPhone, MAX_FENCER_PHOTOS, type ConfirmInput } from "@/lib/fencer-confirm";
import { JOB_FORM_PATH, jobFormState, postFencingJobHref, REQUEST_FORM_PATH } from "@/lib/job-form";

const TODAY = "2026-12-22";
const good: ConfirmInput = {
  confirmed_on: TODAY,
  skills: ["hinge_joint"],
  base_postcode: "2800",
  travel_km: "100",
  work: "yes",
  photoCount: 0,
};
const errorsOf = (over: Partial<ConfirmInput>) => {
  const r = checkConfirm({ ...good, ...over }, TODAY);
  return r.ok ? {} : r.errors;
};

describe("what Ali has to fill in", () => {
  it("the least that counts as confirmed", () => {
    expect(checkConfirm(good, TODAY)).toEqual({
      ok: true,
      value: {
        confirmed_on: TODAY,
        skills: ["hinge_joint"],
        base_postcode: "2800",
        travel_km: 100,
        taking_work: true,
        booked_until: null,
        public_phone: null,
        text_mobile: null,
        notes: null,
      },
    });
  });
  it("an empty form lists every missing answer", () => {
    const r = checkConfirm({ photoCount: 0 }, TODAY);
    expect(r.ok ? [] : Object.keys(r.errors).sort()).toEqual(["base_postcode", "confirmed_on", "skills", "travel_km", "work"]);
  });
  it("made-up skills and distances don't get through", () => {
    expect(errorsOf({ skills: ["brain surgery"] })).toHaveProperty("skills");
    expect(errorsOf({ travel_km: "5000" })).toHaveProperty("travel_km");
  });
  it("the date is a real day, not in the future, not months old", () => {
    for (const d of ["2026-12-23", "2026-02-30", "yesterday", "2026-10-01"]) {
      expect(errorsOf({ confirmed_on: d }), d).toHaveProperty("confirmed_on");
    }
  });
  it("booked up needs a later date", () => {
    expect(errorsOf({ work: "booked", booked_until: TODAY })).toHaveProperty("booked_until");
    expect(errorsOf({ work: "booked", booked_until: "2027-02-01" })).toEqual({});
  });
});

describe("saying yes", () => {
  it("a number is only shown, or texted, when its box is ticked", () => {
    const r = checkConfirm({ ...good, public_phone: "0491 570 006", text_mobile: "0491 570 006" }, TODAY);
    expect(r.ok && [r.value.public_phone, r.value.text_mobile]).toEqual([null, null]);
  });
  it("ticked boxes need a usable number", () => {
    expect(errorsOf({ show_phone: "yes", public_phone: "12" })).toHaveProperty("public_phone");
    expect(errorsOf({ text_ok: "yes", text_mobile: "02 6361 0000" })).toHaveProperty("text_mobile");
    const r = checkConfirm({ ...good, text_ok: "yes", text_mobile: "0491 570 006" }, TODAY);
    expect(r.ok && r.value.text_mobile).toBe("+61491570006");
  });
  it("photos need the fencer's OK, six at most", () => {
    expect(errorsOf({ photoCount: 1 })).toHaveProperty("photos");
    expect(errorsOf({ photoCount: 1, photos_ok: "yes" })).toEqual({});
    expect(errorsOf({ photoCount: MAX_FENCER_PHOTOS + 1, photos_ok: "yes" })).toHaveProperty("photos");
  });
});

it("phone numbers read the way people write them", () => {
  expect(displayPhone("0491570006")).toBe("0491 570 006");
  expect(displayPhone("(02) 6361-0000")).toBe("02 6361 0000");
  expect(displayPhone("1300123456")).toBe("1300 123 456");
  expect(displayPhone("ring me")).toBeNull();
});

describe("is the no-password job form open?", () => {
  it("live, with no settings: closed, and links use the old form", () => {
    for (const env of [{}, { VERCEL_ENV: "production" }, { VERCEL_ENV: "production", SAMPLE_FENCERS: "1" }, { SMS_MODE: "live" }]) {
      expect(jobFormState(env)).toBe("closed");
      expect(postFencingJobHref(env)).toBe(REQUEST_FORM_PATH);
    }
  });
  it("draft previews practise, even if texts are set to test", () => {
    const env = { VERCEL_ENV: "preview", SMS_MODE: "test" };
    expect(jobFormState(env)).toBe("practice");
    expect(postFencingJobHref(env)).toBe(JOB_FORM_PATH);
  });
  it("test mode opens it, but the public links stay on the old form", () => {
    const env = { VERCEL_ENV: "production", SMS_MODE: "test" };
    expect(jobFormState(env)).toBe("test");
    expect(postFencingJobHref(env)).toBe(REQUEST_FORM_PATH);
  });
});
