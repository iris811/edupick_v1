import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "교육비 납입증명서",
  robots: { index: false, follow: false },
};

export default function CertificateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
