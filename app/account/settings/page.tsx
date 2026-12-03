import Link from "next/link";
import { requireAccountUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { marketplaceDb } from "@/lib/db/marketplace";
import { AccountProfileForm } from "@/components/account/account-profile-form";
import { SecuritySettingsForm } from "@/components/account/security-settings-form";
import { NotificationPreferencesForm } from "@/components/account/notification-preferences-form";

export const metadata = { title: "Account settings" };

export default async function AccountSettingsPage() {
  const user = await requireAccountUser();
  const bundle = await db.getProfileBundleByUserId(user.userId);
  if (!bundle) return null;
  const profile = bundle.profile;
  const preferences = await marketplaceDb.getNotificationPreferences(user.userId);

  return <main id="main-content" className="shell max-w-3xl pb-16 pt-8 sm:pt-12">
    <div className="mb-10 border-b border-[#dbe2e3] pb-7">
      <p className="eyebrow">Customer account / Settings</p>
      <h1 className="interface-heading mt-3 text-[2.5rem] sm:text-[3.2rem]">Account details</h1>
      <p className="mt-4 max-w-lg text-sm leading-7 text-surface-700">These details belong to your account and are shared with your provider workspace if you enable one.</p>
    </div>
    <div className="space-y-12">
      <AccountProfileForm initial={{ displayName: profile.displayName, country: profile.country, state: profile.state || "", city: profile.city || "" }} />
      <div className="border-t border-[#dbe2e3] pt-10">
        <SecuritySettingsForm email={user.email} />
      </div>
      <div className="border-t border-[#dbe2e3] pt-10">
        <NotificationPreferencesForm preferences={preferences} />
      </div>
      <div className="border-t border-[#dbe2e3] pt-10">
        <h2 className="text-xl font-semibold text-surface-900">Privacy &amp; data</h2>
        <p className="mt-1 max-w-lg text-sm leading-7 text-surface-600">
          Download a copy of your account records or request deletion. Deletion is reviewed by an operator before it runs, and retained transaction records are pseudonymized rather than described as erased.
        </p>
        <Link href="/account/privacy" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-md border border-[#dbe2e3] bg-white px-4 py-2 text-sm font-medium text-surface-700 shadow-sm hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-teal-500">
          Manage privacy &amp; data
        </Link>
      </div>
    </div>
  </main>;
}
