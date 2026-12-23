import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Inter, Noto_Sans_Sinhala } from "next/font/google";
import AdSense from "@/components/AdSense";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import JsonLd from "@/components/JsonLd";
import { isFirebaseConfigured } from "@/lib/firebase";
import { ADSENSE_CLIENT, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const sinhala = Noto_Sans_Sinhala({ subsets: ["sinhala"], variable: "--font-sinhala", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} – Sinhala Subtitles | සිංහල උපසිරැසි`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: ["Sinhala subtitles", "සිංහල උපසිරැසි", "sinhala sub", "movies sinhala subtitles", "tv series sinhala subtitles"],
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: SITE_NAME, locale: "si_LK", url: "/" },
  twitter: { card: "summary_large_image" },
  // Lets Google verify the site for AdSense, also on pages where the ad script is not loaded.
  ...(ADSENSE_CLIENT && { other: { "google-adsense-account": ADSENSE_CLIENT } }),
};

export const viewport: Viewport = { themeColor: "#09090b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="si" className={`${inter.variable} ${sinhala.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: SITE_NAME,
            url: SITE_URL,
            potentialAction: {
              "@type": "SearchAction",
              target: `${SITE_URL}/search?q={search_term_string}`,
              "query-input": "required name=search_term_string",
            },
          }}
        />
        {!isFirebaseConfigured && (
          <div className="bg-amber-500/15 px-4 py-1.5 text-center text-xs text-amber-200">
            Demo mode: showing sample data. Add your Firebase keys to <code>.env.local</code> to go live.
          </div>
        )}
        <Header />
        <main className="mx-auto max-w-7xl px-4">{children}</main>
        <Footer />
        {ADSENSE_CLIENT && <AdSense client={ADSENSE_CLIENT} />}
        <Analytics />
      </body>
    </html>
  );
}
