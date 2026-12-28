import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/geist-mono/index.css";
import "@fontsource/instrument-serif/latin-italic.css";
import "./globals.css";
import "./workspace-controls.css";
import "./ai-agent-response.css";
import "./shell-polish.css";
import { ThemeProvider } from "../components/ThemeProvider";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "WingOS — Developer Intelligence Workspace",
  description:
    "Inspect live or localhost apps, visualize network & architecture telemetry, and pinpoint root causes with AI.",
  icons: { icon: "/logo.svg" },
};

export default function Root({ children }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
