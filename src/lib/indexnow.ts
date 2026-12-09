// IndexNow: tells Bing, Yandex, Seznam, Naver and others that a page changed,
// so it is crawled within minutes instead of days. Free; the key is public by
// design and is served from /<key>.txt (public/). Google does not take part:
// it reads the sitemap instead.
import "server-only";

const KEY = "32cbe32bf84644f4e085d58e4d35d2a2";
const HOST = "www.hayamegh.com";

export async function pingIndexNow(paths: string[]) {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return;
  if (!paths.length) return;
  try {
    await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: HOST,
        key: KEY,
        keyLocation: `https://${HOST}/${KEY}.txt`,
        urlList: paths.map((path) => `https://${HOST}${path}`),
      }),
      signal: AbortSignal.timeout(4_000),
    });
  } catch {
    // Best effort: the sitemap still lists every page.
  }
}
