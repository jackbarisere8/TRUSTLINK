"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { marketplaceDb } from "@/lib/db/marketplace";
import { publicError } from "@/lib/domain/errors";

export async function markNotificationReadAction(notificationId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Log in to update notifications." };
  try {
    const updated = await marketplaceDb.markNotificationRead(notificationId, user.userId);
    revalidatePath("/account/notifications");
    revalidatePath("/account");
    revalidatePath("/dashboard");
    return { success: updated };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function markAllNotificationsReadAction() {
  const user = await getCurrentUser();
  if (!user) return { error: "Log in to update notifications." };
  try {
    const count = await marketplaceDb.markAllNotificationsRead(user.userId);
    revalidatePath("/account/notifications");
    revalidatePath("/account");
    revalidatePath("/dashboard");
    return { success: true, count };
  } catch (error) {
    return { error: publicError(error) };
  }
}

export async function updateNotificationPreferencesAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return { error: "Log in to update your notification preferences." };
  try {
    const emailNotificationsEnabled = formData.get("emailNotificationsEnabled") === "on";
    const marketingEmailsEnabled = formData.get("marketingEmailsEnabled") === "on";
    const bookingUpdatesEmail = formData.get("bookingUpdatesEmail") === "on";
    const transactionUpdatesEmail = formData.get("transactionUpdatesEmail") === "on";

    const preferences = await marketplaceDb.updateNotificationPreferences(user.userId, {
      emailNotificationsEnabled,
      marketingEmailsEnabled,
      bookingUpdatesEmail,
      transactionUpdatesEmail,
    });
    revalidatePath("/account/settings");
    return { success: true, preferences, message: "Notification preferences updated." };
  } catch (error) {
    return { error: publicError(error) };
  }
}

