import type { Metadata } from "next";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Note KB — Evidence-Grounded Lecture Notebook",
  description:
    "Synchronized stylus handwriting, verbatim & corrected transcripts, speaker-attributed audio, course knowledge graphs, and adaptive mastery.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
