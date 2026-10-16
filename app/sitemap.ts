import type { MetadataRoute } from "next";
import { resolveStorageMode } from "@/lib/db/config";
import { getSupabaseClient } from "@/lib/db/supabase";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://trustlink.ng").replace(/\/+$/, "");

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/providers`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/how-it-works`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/for-businesses`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/for-providers`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/learn`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.4,
    },
  ];

  const providerRoutes: MetadataRoute.Sitemap = [];

  try {
    if (resolveStorageMode(process.env) === "supabase") {
      const client = getSupabaseClient();
      const { data: providers, error } = await client
        .from("provider_profiles")
        .select("user_id, updated_at")
        .eq("marketplace_status", "PUBLISHED")
        .eq("moderation_status", "APPROVED");

      if (!error && Array.isArray(providers) && providers.length > 0) {
        const userIds = providers.map(p => p.user_id);
        const { data: profiles } = await client
          .from("profiles")
          .select("user_id, username")
          .in("user_id", userIds);

        const usernameMap = new Map((profiles || []).map(p => [p.user_id, p.username]));
        for (const provider of providers) {
          const username = usernameMap.get(provider.user_id);
          if (username) {
            providerRoutes.push({
              url: `${baseUrl}/p/${encodeURIComponent(username)}`,
              lastModified: provider.updated_at ? new Date(provider.updated_at) : new Date(),
              changeFrequency: "daily",
              priority: 0.8,
            });
          }
        }
      }
    } else {
      // In local development or testing mode, include illustrative profile
      providerRoutes.push({
        url: `${baseUrl}/p/amaka`,
        lastModified: new Date(),
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  } catch {
    // If database query fails, sitemap still renders cleanly with static routes
  }

  return [...staticRoutes, ...providerRoutes];
}

