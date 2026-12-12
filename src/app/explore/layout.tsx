import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Browse Cars for Rent in Ghana | Hayame",
  description:
    "Browse self-drive cars for rent in Accra and across Ghana. Filter by type, price and dates, then book online with Mobile Money or card.",
  alternates: { canonical: "/explore" },
};

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
