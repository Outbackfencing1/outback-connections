// /fix/<slug>: a business fixes or removes a page we made for it. No account.
import Link from "next/link";
import { notFound } from "next/navigation";
import { isPracticeMode } from "@/lib/practice-mode";
import { publishedContactFor } from "@/lib/published-contact-store";
import { sampleNamed } from "@/lib/sample-fencers";
import { createClient } from "@/lib/supabase/server";
import FixForm from "./FixForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fix or remove a page — Outback Connections", robots: { index: false, follow: false } };

export default async function FixPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sample = isPracticeMode() ? sampleNamed(slug) : null;
  let title = sample?.title;
  let hasNumber = !!sample;
  if (!sample) {
    const supabase = createClient();
    const { data } = await supabase
      .from("listings")
      .select("title, business_id")
      .eq("slug", slug)
      .eq("status", "active")
      .eq("data_source", "scraped")
      .is("user_id", null)
      .maybeSingle();
    if (!data) notFound();
    title = data.title as string;
    hasNumber = !!(await publishedContactFor(supabase, data.business_id));
  }
  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Fix or remove this page</h1>
      <p className="mt-1 text-lg text-neutral-700 [overflow-wrap:anywhere]">{title}</p>
      {isPracticeMode() && (
        <p className="mt-3 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">Draft: nothing is sent or changed.</p>
      )}
      <div className="relative mt-5">
        <FixForm slug={slug} hasNumber={hasNumber} />
      </div>
      <p className="mt-6 text-base">
        <Link href={`/services/listing/${slug}`} className="underline">
          Back to the page
        </Link>
      </p>
    </div>
  );
}
