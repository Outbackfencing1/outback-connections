// Shared top and "not allowed" page for the staff fencer screens.
import Link from "next/link";

export function PracticeBar({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 rounded-lg bg-neutral-900 px-3 py-2 text-base font-semibold text-white">{children}</p>;
}

export function NotAllowed({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold tracking-tight">Ring fencers</h1>
      <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-base text-amber-900">{message}</p>
      <p className="mt-6">
        <Link href="/dashboard" className="underline">
          ← Dashboard
        </Link>
      </p>
    </div>
  );
}
