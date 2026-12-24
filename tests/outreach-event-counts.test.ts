import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  classifyAndDeduplicateOutreachEvents,
  classifySingleOutreachEvent,
} from "@/lib/hub-growth-queue";

const ev = (action: string, outreach_status: string | null, note: string | null = null) => ({
  id: `${action}-${outreach_status}`,
  business_id: "biz-1",
  action,
  outreach_status,
  note,
  created_by: "ali",
  created_at: "2026-12-21T01:00:00Z",
});

describe("outreach events are counted by what staff did", () => {
  it("a note, assignment or follow-up is never a claim, invite or reply", () => {
    for (const action of ["note", "assigned", "follow_up_set"]) {
      for (const status of ["joined", "invite_sent", "interested"]) {
        expect(classifySingleOutreachEvent(ev(action, status))).toBe("admin_note_or_status");
      }
    }
  });

  it("a call or email to an interested business is still a contact", () => {
    expect(classifySingleOutreachEvent(ev("called", "interested"))).toBe("conversation_completed");
    expect(classifySingleOutreachEvent(ev("emailed", "interested"))).toBe("invitation_sent");
  });

  it("an explicit status change is the outcome", () => {
    expect(classifySingleOutreachEvent(ev("status_changed", "joined"))).toBe("profile_claimed");
    expect(classifySingleOutreachEvent(ev("status_changed", "interested"))).toBe("reply_received");
    expect(classifySingleOutreachEvent(ev("status_changed", "not_interested"))).toBe(
      "admin_note_or_status"
    );
  });

  it("a note carried forward by a later save is not a second reply", () => {
    const summary = classifyAndDeduplicateOutreachEvents(
      [
        ev("note", "contacted", "Replied, wants a call"),
        { ...ev("note", "contacted", "Replied, wants a call"), created_at: "2026-12-22T01:00:00Z" },
      ],
      new Set(["ali"])
    );
    expect(summary.byAli.repliesReceived).toBe(1);
  });
});

describe("outreach reads use the real actor column", () => {
  it("never selects or filters on a created_by column", () => {
    for (const file of [
      "app/dashboard/page.tsx",
      "app/dashboard/admin/hub-queue/page.tsx",
      "app/dashboard/admin/contractor-outreach/actions.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain("created_by:actor_user_id");
      expect(source).not.toMatch(/assigned_to, created_by,|eq\("created_by"/);
    }
  });
});
