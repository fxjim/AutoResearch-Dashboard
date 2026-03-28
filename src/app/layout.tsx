import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "Autoresearch Studio",
  description: "Local-first control center for running prompt experiments and comparing variants.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
