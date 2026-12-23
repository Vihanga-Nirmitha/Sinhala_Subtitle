// /ads.txt (IAB standard): lists the ad networks allowed to sell this site's ads. Adsterra doesn't
// need an entry; add its line here if the Adsterra panel ever asks for one.
export const dynamic = "force-static";

const LINES: string[] = [];

export function GET() {
  return new Response(LINES.map((l) => `${l}\n`).join(""), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
