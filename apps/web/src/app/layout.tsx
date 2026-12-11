import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "APMIS", template: "%s · APMIS" },
  description: "Academic Project Management and Intelligence System",
  referrer: "no-referrer",
  applicationName: "APMIS",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "APMIS", statusBarStyle: "default" }
};

export const viewport: Viewport = { themeColor: "#f5f7fb", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
