import type { Metadata } from "next";
import { Geist_Mono, Roboto } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";
import "highlight.js/styles/github-dark.css";

// Font i grubości jak na stronie domowej (300 do lekkich nagłówków, 700 do akcentów).
// latin-ext: polskie znaki (ą, ę, ł…) z tego samego pliku fontu, bez fallbacku systemowego.
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Reqroot",
  description: "Analiza ogłoszeń o pracę i przygotowanie do rozmowy",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: next-themes ustawia klasę .dark skryptem PRZED hydratacją
    // (bez mignięcia jasnego motywu), więc atrybut class na <html> różni się od HTML-a z serwera.
    <html lang="pl" suppressHydrationWarning className={`${roboto.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <SiteHeader />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
