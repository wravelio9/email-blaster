import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Email Blaster — Google Sheets & CSV",
  description: "Kirim email massal terpersonalisasi via SMTP dengan Next.js & TypeScript",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
