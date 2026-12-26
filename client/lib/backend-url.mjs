export function backendOrigin() {
  return (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL ||
    (process.env.VERCEL ? "https://wingos-d6ld.onrender.com" : "http://127.0.0.1:4000")).trim().replace(/\/+$/, "");
}
