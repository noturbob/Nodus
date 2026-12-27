import "./style.css";
import type { ReactNode } from "react";
export const metadata = {
  title: "Nodus · Browser access",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
