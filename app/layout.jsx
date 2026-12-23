import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "@fontsource/instrument-serif/latin-italic.css";
import "./globals.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "WingOS — Web debugging workspace",
  description:
    "Trace a failing request from your browser to a possible handler in your code.",
  icons: { icon: "/logo.svg" },
};
export default function Root({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
