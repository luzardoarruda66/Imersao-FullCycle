import type { Metadata } from "next";
import { Lato } from "next/font/google";
import { ThemeScript } from "@/app/components/theme/theme-script";
import { Toaster } from "@/app/components/ui/toaster";
import "./globals.css";

const lato = Lato({
  variable: "--font-lato",
  subsets: ["latin"],
  weight: ["400", "700", "900"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "Full Cycle Chat",
  description: "Chat do workspace Full Cycle",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Sem `data-theme`, o tema segue o do sistema; com escolha, o script do `<head>` o aplica (design system, "Tema
    // claro e escuro"), e por isso o React aceita o atributo que ele não escreveu.
    <html lang="pt-BR" className={`${lato.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
