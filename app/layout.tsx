import "./globals.css";
import { AutomaticTranslator } from "@/components/AutomaticTranslator";
import { PwaNotificationExperience } from "@/components/PwaNotificationExperience";
import type { Viewport } from "next";

export const metadata = {
  title: "Membership Portal",
  description: "A secure, multilingual membership portal for your organization.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><AutomaticTranslator />{children}<PwaNotificationExperience /></body>
    </html>
  );
}
