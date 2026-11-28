import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "차량 알림",
    manifest: `/r/${token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "차량 알림", statusBarStyle: "default" },
    icons: { apple: "/apple-touch-icon.png" },
    robots: { index: false, follow: false },
  };
}

export default function RideLayout({ children }: { children: React.ReactNode }) {
  return children;
}
