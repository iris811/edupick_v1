import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "학원 소식",
  robots: { index: false, follow: false },
};

export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
