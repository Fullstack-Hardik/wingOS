import FullscreenBrowser from "../../components/FullscreenBrowser";

export const metadata = {
  title: "WingOS Browser — Fullscreen live Chromium",
};

export default async function BrowserPage({ searchParams }) {
  const params = await searchParams;
  const initialUrl = typeof params?.url === "string" ? params.url : "";
  return <FullscreenBrowser initialUrl={initialUrl} />;
}
