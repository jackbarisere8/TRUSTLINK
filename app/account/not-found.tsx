import Link from "next/link";

export default function AccountNotFound() {
  return (
    <main id="main-content" className="shell max-w-md py-16 text-center">
      <p className="text-surface-600 text-xs font-bold mb-4">404</p>
      <h1 className="font-sans text-4xl md:text-5xl font-normal text-navy-900 tracking-tight mb-4">
        Page not found.
      </h1>
      <p className="text-surface-500 text-base mb-8 leading-relaxed">
        The link you followed may have expired, been moved, or never existed. If someone shared a job link with you, ask them to send it again.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link
          href="/"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-navy-900 text-white text-sm font-semibold rounded transition-colors hover:bg-navy-800"
        >
          Go home
        </Link>
        <Link
          href="/account"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 border border-surface-200 text-navy-900 text-sm font-semibold rounded transition-colors hover:border-surface-300 hover:bg-surface-100"
        >
          Back to account
        </Link>
      </div>
    </main>
  );
}

