import { describe, expect, it } from "vitest";
import { contactFromRawPayload, contactFromRawPayloads } from "../lib/private-contact";

describe("contactFromRawPayload", () => {
  it("reads the phone and email the directory forms store", () => {
    expect(contactFromRawPayload({ phone: "02 6300 0000", email: "office@example.com.au" })).toEqual({
      phone: "02 6300 0000",
      email: "office@example.com.au",
    });
  });

  it("falls back to the bulk-import key names", () => {
    expect(
      contactFromRawPayload({ phone: "", formatted_phone_number: "(02) 6300 0001", email_1: "a@example.com.au" })
    ).toEqual({ phone: "(02) 6300 0001", email: "a@example.com.au" });
  });

  it("treats blank, missing and non-text values as no contact", () => {
    expect(contactFromRawPayload({ phone: "   ", email: null })).toEqual({ phone: null, email: null });
    expect(contactFromRawPayload({ phone: 263000000 })).toEqual({ phone: null, email: null });
  });

  it("returns no contact for payloads that are not objects", () => {
    for (const payload of [null, undefined, "0263000000", ["0263000000"], 7]) {
      expect(contactFromRawPayload(payload)).toEqual({ phone: null, email: null });
    }
  });
});

describe("contactFromRawPayloads", () => {
  it("takes the first non-empty phone and email across source rows", () => {
    expect(
      contactFromRawPayloads([
        { phone: "", email: "first@example.com.au" },
        { phone: "02 6300 0002", email: "second@example.com.au" },
      ])
    ).toEqual({ phone: "02 6300 0002", email: "first@example.com.au" });
  });

  it("returns no contact when there are no source rows", () => {
    expect(contactFromRawPayloads([])).toEqual({ phone: null, email: null });
  });
});
