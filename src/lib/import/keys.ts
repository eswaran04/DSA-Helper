/** Sites whose query strings only carry tracking or view state. */
const IGNORE_QUERY = ["leetcode.com", "geeksforgeeks.org", "neetcode.io", "takeuforward.org"];

/** A stable key for a problem link, so small URL differences still match. */
export function linkKey(link: string): string {
  try {
    const url = new URL(link);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "").replace(/\/(description|editorial|solutions)$/, "");
    const query = IGNORE_QUERY.some((h) => host === h || host.endsWith(`.${h}`)) ? "" : url.search;
    return `link:${host}${path}${query}`;
  } catch {
    return `link:${link}`;
  }
}

export function titleKey(title: string): string {
  return `title:${title.toLowerCase().replace(/\s+/g, " ").trim()}`;
}
