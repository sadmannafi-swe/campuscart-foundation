/**
 * index.html's title, description and social tags are defaults for readers that don't
 * run JavaScript, such as link previews in chat apps. Each carries HEAD_DEFAULT_ATTR.
 * Pages render their own (React moves them into <head>), and a page with two
 * descriptions leaves search engines to pick one. So once a page has its own tag, the
 * default with that name goes. When the attribute has a value, that value names the tag
 * that replaces the default: og:image's size goes once a page has its own og:image.
 *
 * This file imports nothing: src/main.tsx runs it at startup.
 */
export const HEAD_DEFAULT_ATTR = "data-head-default";

/** "title", or a <meta>'s name or property. */
const nameOf = (el: Element) =>
  el.localName === "title"
    ? "title"
    : (el.getAttribute("name") ?? el.getAttribute("property") ?? "");

/** Removes each default that the page's own tags replace. Returns how many are left. */
export function dropReplacedDefaults(head: ParentNode): number {
  const own = new Set<string>();
  const defaults: Element[] = [];
  for (const el of head.querySelectorAll("title, meta")) {
    if (el.hasAttribute(HEAD_DEFAULT_ATTR)) defaults.push(el);
    else own.add(nameOf(el));
  }
  let left = 0;
  for (const el of defaults) {
    if (own.has(el.getAttribute(HEAD_DEFAULT_ATTR) || nameOf(el))) el.remove();
    else left++;
  }
  return left;
}

/** From startup on, keeps <head> to one tag of each name as pages render theirs. */
export function watchHeadDefaults(head: HTMLHeadElement = document.head): void {
  if (!dropReplacedDefaults(head)) return;
  const observer = new MutationObserver(() => {
    if (!dropReplacedDefaults(head)) observer.disconnect();
  });
  observer.observe(head, { childList: true });
}
