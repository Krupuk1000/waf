import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "RSMM WAF Command Center | SafeLine & Wazuh Security Operations",
  description:
    "Pusat kendali WAF, statistik lalu lintas, peta ancaman siber real-time, inspeksi payload, dan manajemen proteksi RSJ dr. H. Marzoeki Mahdi Bogor.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#060b16] text-[#f1f5f9] font-sans antialiased selection:bg-[#38bdf8]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
