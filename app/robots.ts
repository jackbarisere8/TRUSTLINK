import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://trustlink.ng";

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/providers",
          "/p/",
          "/how-it-works",
          "/for-businesses",
          "/for-providers",
          "/terms",
          "/privacy",
          "/learn",
        ],
        disallow: [
          "/admin",
          "/admin/",
          "/account",
          "/account/",
          "/dashboard",
          "/dashboard/",
          "/disputes",
          "/disputes/",
          "/api/",
          "/auth/",
          "/bookings/",
          "/j/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}

