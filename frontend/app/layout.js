import { Inter, JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./design-tokens.css";
import "./globals.css";
import "./editorial.css";
import "./cosmic.css";
import { WorkspaceProvider } from "@/components/providers/WorkspaceProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { WorkspaceUIProvider } from "@/components/providers/WorkspaceUIProvider";
import { MotionProvider } from "@/components/motion/MotionPrimitives";

const inter = Inter({
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-cx-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-br-display",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-br-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-br-mono",
  display: "swap",
});

const SITE_URL = "https://briefready-lime.vercel.app";

export const viewport = {
  themeColor: "#050711",
  width: "device-width",
  initialScale: 1,
};

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "BriefReady — Turn Unclear Requirements Into Brilliant Projects",
    template: "%s | BriefReady",
  },
  description:
    "BriefReady AI transforms unclear conversations into structured project briefs, verified CONFIRMED/UNCLEAR/MISSING requirements, realistic cost estimates, and transparent client–freelancer collaboration.",
  keywords: [
    "AI project requirements analysis",
    "AI project brief generator",
    "project requirement management",
    "project cost estimation",
    "AI freelancer matching",
    "client freelancer collaboration",
    "freelancer project management",
  ],
  applicationName: "BriefReady",
  authors: [{ name: "BriefReady" }],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "BriefReady",
    title: "BriefReady — Turn Unclear Requirements Into Brilliant Projects",
    description:
      "Transform raw client requests into verified project briefs, prioritized clarifications, planning cost ranges, and transparent freelancer execution.",
  },
  twitter: {
    card: "summary_large_image",
    title: "BriefReady — AI Project Requirement Analysis & Brief Generator",
    description:
      "Stop building on assumptions. Turn unclear conversations into structured briefs with verbatim source-excerpt verification.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${spaceGrotesk.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <MotionProvider>
          <WorkspaceProvider>
            <AuthProvider>
              <WorkspaceUIProvider>{children}</WorkspaceUIProvider>
            </AuthProvider>
          </WorkspaceProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
