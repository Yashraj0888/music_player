import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";

export const metadata: Metadata = {
  title: "Nightpress — Local music player",
  description: "Play your own music, directly from your device.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-180.png" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Nightpress",
  },
};
export const viewport: Viewport = {
  themeColor: "#111110",
  viewportFit: "cover",
  colorScheme: "dark",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
