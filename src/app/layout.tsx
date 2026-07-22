import type { Metadata } from "next";
import { Space_Grotesk, Inter, JetBrains_Mono } from "next/font/google";
import { IconProvider } from "@/components/icon-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

// Anti-flash: roda antes do paint, define a classe `dark` no <html> a partir do
// tema salvo. PADRÃO = ESCURO ("modo oficina" — direção aprovada pelo fundador).
// Claro só quando o usuário escolher.
const temaScript = `(function(){try{var t=localStorage.getItem('tema');var d=t!=='light';document.documentElement.classList[d?'add':'remove']('dark');}catch(e){document.documentElement.classList.add('dark');}})();`;

// Fontes self-hosted (sem @import render-blocking), design system do grupo Eita:
// Space Grotesk (display/números/preços) + Inter (interface) + JetBrains Mono
// (identificadores técnicos/tabular). Chakra Petch fica SÓ no logo (vetorizado
// nos SVGs — não precisa carregar a fonte). Variáveis mantidas
// (--font-display/-body/-numeric) para não gerar churn nos consumidores.
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-numeric", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://sistema-g-delta.vercel.app"),
  title: "Eita Gestão",
  description: "A inteligência que faz a sua oficina dar lucro. Gestão para oficinas de funilaria e pintura.",
  openGraph: {
    title: "Eita Gestão",
    description: "Monte o orçamento e veja lucro e margem ao vivo. Gestão para oficinas de funilaria e pintura.",
    url: "/",
    siteName: "Eita Gestão",
    locale: "pt_BR",
    type: "website",
    images: ["/brand/eita-gestao-og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Eita Gestão",
    description: "Monte o orçamento e veja lucro e margem ao vivo.",
    images: ["/brand/eita-gestao-og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`h-full antialiased ${display.variable} ${body.variable} ${mono.variable}`}>
      <body className="min-h-full flex flex-col bg-bg text-fg">
        <script dangerouslySetInnerHTML={{ __html: temaScript }} />
        <IconProvider>
          {children}
          <div className="fixed bottom-4 right-4 z-50">
            <ThemeToggle />
          </div>
        </IconProvider>
      </body>
    </html>
  );
}
