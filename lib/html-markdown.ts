// Turns the HTML of an essay in a friend's feed back into simple Markdown, so
// the app renders friends' essays with the same renderer as your own (which
// are stored as Markdown). Covers what `marked` writes for an essay —
// headings, paragraphs, emphasis, links, images, lists, quotes, code, rules —
// and drops any other tag but keeps its text.

const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
};

function decode(text: string): string {
  return text
    .replace(/&(nbsp|lt|gt|quot|apos|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  return m ? decode(m[2] ?? m[3] ?? "") : undefined;
}

export function htmlToMarkdown(html: string): string {
  const code: string[] = [];
  const keep = (markdown: string) => `\u0000${code.push(markdown) - 1}\u0000`;
  let s = html.replace(/\r/g, "");
  s = s.replace(/<pre[^>]*>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_, text) =>
    `\n\n${keep(`\`\`\`\n${decode(text.replace(/<[^>]+>/g, "")).replace(/\n+$/, "")}\n\`\`\``)}\n\n`,
  );
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, text) => keep(`\`${decode(text.replace(/<[^>]+>/g, ""))}\``));
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = attr(tag, "src");
    return src ? `![${attr(tag, "alt") ?? ""}](${src})` : "";
  });
  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attrs, text) => {
    const href = attr(`<a ${attrs}>`, "href");
    return href ? `[${text}](${href})` : text;
  });
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, text) => `\n\n${"#".repeat(Number(level))} ${text.trim()}\n\n`);
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  s = s.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) =>
    `\n\n${inner.replace(/<\/?p[^>]*>/gi, "\n").trim().split("\n").filter((l: string) => l.trim()).map((l: string) => `> ${l.trim()}`).join("\n")}\n\n`,
  );
  s = s.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    let n = 0;
    return `\n\n${inner.replace(/>\s+</g, "><").replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m: string, item: string) => `${++n}. ${item.trim()}\n`)}\n`;
  });
  s = s.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) =>
    `\n\n${inner.replace(/>\s+</g, "><").replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m: string, item: string) => `- ${item.trim()}\n`)}\n`,
  );
  s = s.replace(/<hr\s*\/?>/gi, "\n\n---\n\n");
  s = s.replace(/<br\s*\/?>/gi, "  \n");
  s = s.replace(/<\/p>/gi, "\n\n").replace(/<p[^>]*>/gi, "");
  s = s.replace(/<[^>]+>/g, "");
  s = decode(s);
  s = s.replace(/[ \t]+\n/g, (m) => (m.endsWith("  \n") ? "  \n" : "\n")).replace(/\n{3,}/g, "\n\n").trim();
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => code[Number(i)]);
}
