/** Crawlers, link previews and scripted clients (by User-Agent). Used to keep them off routes that cost
 *  Firestore reads/writes: subtitle downloads and missed-search logging. */
export const BOT_UA = /bot|crawl|spider|slurp|preview|fetch|monitor|curl|wget|python|headless|scrap|http-?client|java\/|go-http|axios|node-fetch|okhttp|libwww|facebookexternalhit|whatsapp|telegram|discord|skype|embedly|lighthouse/i;

export const isBot = (userAgent: string | null | undefined) => !userAgent || BOT_UA.test(userAgent);
