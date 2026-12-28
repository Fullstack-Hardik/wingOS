// Loaded only by the isolated test server. Exercise Better Auth state and cookies
// without exchanging credentials with a real GitHub account.
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url || input);
  if (
    url.origin === "https://github.com" &&
    url.pathname === "/login/oauth/access_token"
  ) {
    return Response.json({
      access_token: new URLSearchParams(init.body).get("code"),
      token_type: "bearer",
    });
  }
  if (url.origin === "https://api.github.com") {
    const id = new Headers(init.headers).get("authorization").split(" ")[1];
    if (url.pathname === "/user/repos")
      return Response.json([
        { full_name: "owner/demo", private: false, default_branch: "main" },
        { full_name: "private/demo", private: true },
      ]);
    if (url.pathname.includes("/commits/")) return Response.json({ sha: "c".repeat(40) });
    if (url.pathname.includes("/git/trees/"))
      return Response.json({
        sha: "a".repeat(40),
        tree: [
          { type: "blob", path: "server.js", size: 40, sha: "b".repeat(40) },
        ],
      });
    if (url.pathname.includes("/git/blobs/"))
      return Response.json({
        encoding: "base64",
        content: Buffer.from("app.get('/hello', handler)").toString("base64"),
      });
    const email = "tester" + id + "@example.org";
    return Response.json(
      url.pathname === "/user/emails"
        ? [{ email, primary: true, verified: true }]
        : { id: Number(id), login: "tester" + id, email },
    );
  }
  if (url.hostname !== "127.0.0.1") throw Error("Unexpected external request");
  return original(input, init);
};
