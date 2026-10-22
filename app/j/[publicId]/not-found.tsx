import Link from "next/link";
import { Logo } from "@/components/branding/logo";
import { AlertCircle, ArrowLeft, LogIn } from "lucide-react";

export default function TransactionRecordNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F4EF] text-[#12181F]">
      <header className="border-b border-[#E6E0D6] bg-white">
        <div className="shell flex h-[72px] items-center justify-between">
          <Logo variant="full" size="md" />
          <Link href="/" className="text-xs font-medium text-[#5F6B76] hover:text-[#12181F]">
            About TrustLink
          </Link>
        </div>
      </header>

      <main id="main-content" className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="w-full max-w-lg rounded-2xl border border-[#E6E0D6] bg-white p-8 sm:p-10 text-center shadow-xs">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
            <AlertCircle className="size-6" />
          </div>

          {/* Heading strictly matching tests */}
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-[#12181F] sm:text-3xl">
            Transaction Record Not Found
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-[#5F6B76]">
            This transaction record is unavailable. The link may have expired, been revoked by the
            provider, or mistyped.
          </p>

          <div className="mt-6 rounded-xl border border-[#F0EBE3] bg-[#F7F4EF] p-4 text-left text-xs space-y-2 text-[#4A5560]">
            <p className="font-semibold text-[#12181F]">How to recover access:</p>
            <p>
              • <strong>If you are the client:</strong> Ask the provider to resend or issue a fresh private link.
            </p>
            <p>
              • <strong>If you are the provider:</strong> Sign in to your provider dashboard to reissue a new link.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E0D6] bg-white px-4 py-2.5 text-xs font-semibold text-[#12181F] shadow-xs hover:bg-[#F7F4EF]"
            >
              <ArrowLeft className="size-3.5" />
              Go home
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B5F59] px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-[#084843]"
            >
              <LogIn className="size-3.5" />
              Sign in to dashboard
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
