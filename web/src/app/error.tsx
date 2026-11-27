"use client";

import { ErrorState } from "@/components/states";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24">
      <ErrorState error={null} onRetry={reset} />
    </div>
  );
}
