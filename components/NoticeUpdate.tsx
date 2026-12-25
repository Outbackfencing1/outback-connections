// components/NoticeUpdate.tsx
// The privacy notice promises a banner for at least 14 days after a real
// change. Set SHOW_UNTIL at least 14 days past the day the change goes live.
import Link from "next/link";

const SHOW_UNTIL = "2027-01-18";

export default function NoticeUpdate() {
  if (new Date().toISOString().slice(0, 10) > SHOW_UNTIL) return null;
  return (
    <p className="border-b border-neutral-200 bg-white px-4 py-2 text-center text-sm text-neutral-700">
      We&apos;ve updated our{" "}
      <Link href="/privacy" className="underline">
        privacy
      </Link>{" "}
      and{" "}
      <Link href="/cookies" className="underline">
        cookies
      </Link>{" "}
      notices.
    </p>
  );
}
