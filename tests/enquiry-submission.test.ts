import { beforeEach, describe, expect, it, vi } from "vitest";

type StoredEnquiry = {
  anonymised_id: string;
  created_at: string;
  listing_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  postcode: string | null;
  message: string;
  consent_ip: string | null;
  status: string;
  forwarded_at: string | null;
  forwarded_via: string | null;
  notes: string | null;
};

const state = vi.hoisted(() => ({
  enquiries: [] as StoredEnquiry[],
  seq: 0,
  listing: {
    id: "aaaa0000-0000-4000-8000-000000000001",
    title: "Orange Synthetic Fencer",
    slug: "orange-synthetic-fencer-2800",
    kind: "service_offering",
    vertical: "service",
    status: "active",
    expires_at: "2028-01-01T00:00:00.000Z",
    business_id: "11111111-1111-4111-8111-111111111101",
    user_id: null as string | null,
    data_source: "scraped",
    contact_email: null as string | null,
    category: { slug: "fencing-contractor", label: "Fencing contractor" },
    business: {
      claim_status: "unclaimed",
      claimed_by: null as string | null,
      trading_name: "Orange Synthetic Fencer",
      contact_email: null as string | null,
    },
  },
  emailImpl: vi.fn(),
  loggedEvents: [] as unknown[],
}));

function makeEnquiryQuery() {
  const filters: Array<(r: StoredEnquiry) => boolean> = [];
  let isHeadCount = false;

  const matches = () => state.enquiries.filter((r) => filters.every((fn) => fn(r)));

  const builder = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) isHeadCount = true;
      return builder;
    },
    eq: (col: keyof StoredEnquiry, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    is: (col: keyof StoredEnquiry, val: null) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    neq: (col: keyof StoredEnquiry, val: unknown) => {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    gte: (col: keyof StoredEnquiry, val: string) => {
      filters.push((r) => String(r[col] ?? "") >= val);
      return builder;
    },
    order: () => builder,
    limit: () => builder,
    maybeSingle: async () => {
      const m = matches();
      return { data: m[m.length - 1] ?? null, error: null };
    },
    then: (
      onFulfilled?: (v: { count?: number; data?: StoredEnquiry[]; error: null }) => unknown
    ) => {
      const m = matches();
      const result = isHeadCount ? { count: m.length, error: null } : { data: m, error: null };
      return Promise.resolve(result).then(onFulfilled);
    },
  };
  return builder;
}

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.55", "user-agent": "Vitest" }),
}));

vi.mock("@/lib/analytics", () => ({
  logEvent: async (args: unknown) => {
    state.loggedEvents.push(args);
  },
}));

vi.mock("@/lib/regions", () => ({
  regionsForPostcodes: async (pcs: string[]) =>
    new Map(pcs.map((p) => [p, { region_name: "Orange", state: "NSW" }])),
}));

vi.mock("@/lib/email", () => ({
  NOTIFICATION_TO: "team@example.test",
  escapeHtml: (s: string) => s,
  buildTextFooter: () => "",
  buildHtmlFooter: () => "",
  sendEmail: (...args: unknown[]) => state.emailImpl(...args),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === "listings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: state.listing, error: null }),
            }),
          }),
        };
      }
      if (table === "listing_enquiries") {
        return {
          select: (cols?: string, opts?: { count?: string; head?: boolean }) =>
            makeEnquiryQuery().select(cols, opts),
          insert: (payload: Partial<StoredEnquiry>) => ({
            select: () => ({
              maybeSingle: async () => {
                await Promise.resolve();
                state.seq += 1;
                const ref = `ENQ-UNIT-${String(state.seq).padStart(4, "0")}`;
                const row: StoredEnquiry = {
                  anonymised_id: ref,
                  created_at: new Date().toISOString(),
                  listing_id: payload.listing_id!,
                  name: payload.name!,
                  email: payload.email ?? null,
                  phone: payload.phone ?? null,
                  postcode: payload.postcode ?? null,
                  message: payload.message!,
                  consent_ip: payload.consent_ip ?? null,
                  status: "new",
                  forwarded_at: null,
                  forwarded_via: null,
                  notes: null,
                };
                state.enquiries.push(row);
                return { data: { anonymised_id: ref }, error: null };
              },
            }),
          }),
          update: (patch: Partial<StoredEnquiry>) => ({
            eq: async (col: keyof StoredEnquiry, val: unknown) => {
              for (const r of state.enquiries) {
                if (r[col] === val) Object.assign(r, patch);
              }
              return { error: null };
            },
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

import { submitEnquiry } from "@/app/listings/enquiry-actions";

function makeFormData(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("listing_id", state.listing.id);
  fd.set("name", "Pat Grazier");
  fd.set("phone", "0499 111 222");
  fd.set("email", "");
  fd.set("postcode", "2800");
  fd.set("message", "800m boundary repair near Orange Racecourse with two gates.");
  fd.set("consent", "on");
  fd.set("website", "");
  for (const [k, v] of Object.entries(overrides)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  state.enquiries = [];
  state.seq = 0;
  state.loggedEvents = [];
  state.listing.data_source = "scraped";
  state.listing.contact_email = null;
  state.listing.business = {
    claim_status: "unclaimed",
    claimed_by: null,
    trading_name: "Orange Synthetic Fencer",
    contact_email: null,
  };
  state.emailImpl.mockReset();
  state.emailImpl.mockResolvedValue({ ok: true, id: "email-ok" });
});

describe("submitEnquiry reliability, dedupe & notification fallback", () => {
  it("saves once on normal unclaimed submission and sends team copy", async () => {
    const res = await submitEnquiry(makeFormData());
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
    expect(state.enquiries).toHaveLength(1);
    expect(state.enquiries[0].status).toBe("new");
    expect(state.emailImpl).toHaveBeenCalledTimes(1);
  });

  it("coalesces concurrent identical double-submits into a single row and single email", async () => {
    const [r1, r2] = await Promise.all([
      submitEnquiry(makeFormData()),
      submitEnquiry(makeFormData()),
    ]);
    expect(r1).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
    expect(r2).toEqual(r1);
    expect(state.enquiries).toHaveLength(1);
    expect(state.emailImpl).toHaveBeenCalledTimes(1);
  });

  it("returns the existing reference without duplicating on sequential retry within 15 mins", async () => {
    const first = await submitEnquiry(makeFormData());
    const retry = await submitEnquiry(makeFormData());
    expect(retry).toEqual(first);
    expect(state.enquiries).toHaveLength(1);
    expect(state.emailImpl).toHaveBeenCalledTimes(1);
  });

  it("saves and sends a resubmission that corrects a contact detail", async () => {
    await submitEnquiry(makeFormData({ email: "farmre@example.test" }));
    await submitEnquiry(makeFormData({ email: "farmer@example.test" }));
    await submitEnquiry(makeFormData({ email: "farmer@example.test", postcode: "2795" }));
    expect(state.enquiries.map((e) => [e.email, e.postcode])).toEqual([
      ["farmre@example.test", "2800"],
      ["farmer@example.test", "2800"],
      ["farmer@example.test", "2795"],
    ]);
    expect(state.emailImpl).toHaveBeenCalledTimes(3);
  });

  it("retains enquiry at status='new' and records failure note when team email returns 500", async () => {
    state.emailImpl.mockResolvedValue({
      ok: false,
      logged: false,
      reason: "api_error",
      status: 500,
      error: "outage",
    });

    const res = await submitEnquiry(makeFormData());
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
    expect(state.enquiries).toHaveLength(1);
    expect(state.enquiries[0].status).toBe("new");
    expect(state.enquiries[0].notes).toContain("Team notification email failed");
  });

  it("falls back to business.contact_email for claimed listing and marks forwarded on email success", async () => {
    state.listing.data_source = "claimed";
    state.listing.contact_email = null;
    state.listing.business = {
      claim_status: "claimed",
      claimed_by: "22222222-2222-4222-8222-222222222202",
      trading_name: "Orange Claimed Fencer",
      contact_email: "owner@example.test",
    };

    const res = await submitEnquiry(makeFormData({ email: "farmer@example.test" }));
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: true });
    expect(state.emailImpl).toHaveBeenCalledTimes(2);
    // The business is emailed first; the team copy goes last so it can say
    // whether a person still has to pass the request on.
    expect(state.emailImpl.mock.calls[0][0]).toMatchObject({ to: "owner@example.test" });
    expect(state.emailImpl.mock.calls[1][0]).toMatchObject({ to: "team@example.test" });
    expect(state.enquiries[0].status).toBe("forwarded");
    expect(state.enquiries[0].forwarded_via).toBe("email_direct");
  });

  it("retains claimed enquiry as status='new' and logs note when direct email throws", async () => {
    state.listing.data_source = "claimed";
    state.listing.business = {
      claim_status: "claimed",
      claimed_by: "22222222-2222-4222-8222-222222222202",
      trading_name: "Orange Claimed Fencer",
      contact_email: "owner@example.test",
    };
    state.emailImpl.mockRejectedValue(new Error("network drop"));

    const res = await submitEnquiry(makeFormData());
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
    expect(state.enquiries[0].status).toBe("new");
    expect(state.enquiries[0].forwarded_via).toBeNull();
    expect(state.enquiries[0].notes).toContain("Direct email to contractor failed");
  });
});

describe("submitEnquiry never emails a farmer's details to an address nobody has claimed", () => {
  // `abn_verified` and `trusted` are set by staff on rows no owner controls,
  // so the email on file is one we found online (AGENTS.md rules 2 and 3).
  for (const status of ["abn_verified", "trusted"]) {
    it(`holds a scraped ${status} business with no approved claim for a person to forward`, async () => {
      state.listing.data_source = "scraped";
      state.listing.contact_email = "found-online@example.test";
      state.listing.business = {
        claim_status: status,
        claimed_by: null,
        trading_name: "Orange Synthetic Fencer",
        contact_email: "found-online@example.test",
      };

      const res = await submitEnquiry(makeFormData({ email: "farmer@example.test" }));
      expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
      expect(state.emailImpl).toHaveBeenCalledTimes(1);
      expect(state.emailImpl.mock.calls[0][0]).toMatchObject({ to: "team@example.test" });
      expect(String(state.emailImpl.mock.calls[0][0].text)).toContain("NOT CLAIMED, forward it");
      expect(state.enquiries[0].status).toBe("new");
    });
  }

  it("emails the owner directly once an approved claim has linked the business", async () => {
    state.listing.data_source = "scraped";
    state.listing.contact_email = null;
    state.listing.business = {
      claim_status: "abn_verified",
      claimed_by: "22222222-2222-4222-8222-222222222202",
      trading_name: "Orange Claimed Fencer",
      contact_email: "owner@example.test",
    };

    const res = await submitEnquiry(makeFormData({ email: "farmer@example.test" }));
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: true });
    // The business is emailed first; the team copy goes last so it can say
    // whether a person still has to pass the request on.
    expect(state.emailImpl.mock.calls[0][0]).toMatchObject({ to: "owner@example.test" });
    expect(state.emailImpl.mock.calls[1][0]).toMatchObject({ to: "team@example.test" });
  });

  it("does not borrow an unclaimed business's email for an owner-posted listing", async () => {
    state.listing.data_source = "manual";
    state.listing.contact_email = null;
    state.listing.business = {
      claim_status: "unclaimed",
      claimed_by: null,
      trading_name: "Orange Synthetic Fencer",
      contact_email: "found-online@example.test",
    };

    const res = await submitEnquiry(makeFormData());
    expect(res).toEqual({ ok: true, reference: "ENQ-UNIT-0001", direct: false });
    expect(state.emailImpl).toHaveBeenCalledTimes(1);
    expect(state.emailImpl.mock.calls[0][0]).toMatchObject({ to: "team@example.test" });
  });
});
