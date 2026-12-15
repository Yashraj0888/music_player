import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fredoka/wght.css";
import "@fontsource-variable/playfair-display/wght-italic.css";
import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import "./library.css";

export const metadata: Metadata = {
  title: "Let's Play — Local music player",
  description: "Play your own music, directly from your device.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-180.png" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Let's Play",
  },
};
export const viewport: Viewport = {
  themeColor: "#F7EFE6",
  viewportFit: "cover",
  colorScheme: "light dark",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){
              var root=document.documentElement,t;
              try{t=localStorage.getItem("np-theme")}catch{}
              root.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
            })()`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
