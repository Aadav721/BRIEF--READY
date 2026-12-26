import "@/app/workspace-theme.css";
import { wsDisplayFont, wsMonoFont, wsSansFont } from "@/app/workspace-fonts";

export const metadata = {
  robots: { index: false, follow: false },
};

export default function AuthenticatedLayout({ children }) {
  return (
    <div className={`${wsDisplayFont.variable} ${wsSansFont.variable} ${wsMonoFont.variable}`}>
      {children}
    </div>
  );
}
