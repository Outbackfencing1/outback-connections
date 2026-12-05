// components/detail/QuickPostExtras.tsx
// On a job posted through the no-account quick form: who to ask for (first
// name only) and the poster's photos. Renders nothing for any other row.
import { quickPostDisplay } from "@/lib/guest-post";

export default function QuickPostExtras({
  metadata,
  dataSource,
}: {
  metadata: unknown;
  dataSource: string | null | undefined;
}) {
  const { firstName, photos } = quickPostDisplay(metadata, dataSource);
  if (!firstName && photos.length === 0) return null;
  return (
    <div className="mt-4 space-y-3">
      {firstName && (
        <p className="text-sm text-neutral-700">
          Posted by <span className="font-semibold">{firstName}</span>
        </p>
      )}
      {photos.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Photos of the job">
          {photos.map((src, i) => (
            <li key={src}>
              <a href={src} target="_blank" rel="noopener noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public URL, already shrunk in the browser */}
                <img
                  src={src}
                  alt={`Job photo ${i + 1}`}
                  loading="lazy"
                  className="aspect-[4/3] w-full rounded-lg border border-neutral-200 object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
