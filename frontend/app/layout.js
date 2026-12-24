import { Barlow_Condensed, DM_Sans, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import "./editorial.css";
import { WorkspaceProvider } from "@/components/providers/WorkspaceProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-ed-serif",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ed-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ed-mono",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-ed-display",
  display: "swap",
});

export const metadata = {
  title: "BriefReady — Turn Unclear Requests Into Clear Project Briefs",
  description:
    "BriefReady helps freelancers and small teams transform vague client requests into structured, actionable project briefs with clear CONFIRMED, UNCLEAR, and MISSING tracking.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${dmSans.variable} ${jetbrainsMono.variable} ${barlowCondensed.variable}`}
    >
      <body>
        <WorkspaceProvider>
          <AuthProvider>{children}</AuthProvider>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
