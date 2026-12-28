export default function robots() {
  const baseUrl = "https://briefready-lime.vercel.app";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/features", "/about", "/contact"],
        disallow: [
          "/admin",
          "/client/",
          "/freelancer/",
          "/freelancers",
          "/dashboard",
          "/create",
          "/analysis",
          "/brief",
          "/brief-studio",
          "/onboarding",
          "/auth/",
          "/forgot-password",
          "/login",
          "/signup",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
