"use client";

import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="grid min-h-screen place-items-center bg-sand px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-extrabold">Something broke while loading this screen</h1>
        <p className="mt-2 text-sm text-ink-soft">The mock data is still here. Try the screen again.</p>
        <Button className="mt-5" onClick={() => reset()}>Try again</Button>
      </div>
    </div>
  );
}
