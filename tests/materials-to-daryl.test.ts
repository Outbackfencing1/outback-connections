// "Get the mesh and pickets priced": what Daryl is sent. The email is caught
// here, so nothing leaves the computer.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Sent = { to: string; subject: string; text: string; html: string };
const { sent, answer } = vi.hoisted(() => ({ sent: [] as Sent[], answer: { ok: true } as { ok: boolean; reason?: string } }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<object>()),
  sendEmail: async (mail: Sent) => {
    sent.push(mail);
    return answer;
  },
}));

import { sendToDaryl } from "@/lib/fencing-job-server";
import { DARYL_SALES_EMAIL } from "@/lib/outback-products";
import { parseAuMobile } from "@/lib/au-mobile";

const job = { reference: "JOB-TEST1", skill: "hinge_joint", postcode: "2800", timing: "within_1_month" };
const ask = { name: "Sam <b>Test</b>", mobile: parseAuMobile("0491 570 110")!, metres: 1200 };

describe("the materials price request", () => {
  beforeEach(() => {
    sent.length = 0;
    Object.assign(answer, { ok: true, reason: undefined });
  });

  it("goes to Daryl, with the metres, the place and who to ring", async () => {
    expect(await sendToDaryl(job, ask)).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(DARYL_SALES_EMAIL);
    expect(sent[0].subject).toBe("Price mesh and pickets: 1,200 m near Orange 2800 (JOB-TEST1)");
    for (const words of ["about 1,200 m of stock fence", "0491 570 110", "Orange 2800"]) expect(sent[0].text).toContain(words);
    expect(sent[0].html).not.toContain("<b>Test</b>");
  });

  it("says so when it didn't send", async () => {
    Object.assign(answer, { ok: false, reason: "api_error" });
    expect(await sendToDaryl(job, ask)).toBe(false);
  });
});
