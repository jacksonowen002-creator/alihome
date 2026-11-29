import { Button } from "@/components/ui/button";
import { Logo } from "@/components/site/logo";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center bg-sand px-6">
      <div className="max-w-md text-center">
        <div className="flex justify-center"><Logo /></div>
        <h1 className="mt-6 text-3xl font-extrabold">That page is not on Alihome</h1>
        <p className="mt-2 text-sm leading-6 text-ink-soft">The link may be from an old quote. Head back to services or the admin desk.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link href="/"><Button>Home</Button></Link>
          <Link href="/services"><Button variant="secondary">Services</Button></Link>
        </div>
      </div>
    </div>
  );
}
