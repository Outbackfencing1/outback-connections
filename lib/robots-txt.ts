// lib/robots-txt.ts
// Reads a website's robots.txt the way RFC 9309 asks: our own group if it names
// us, otherwise the "*" group, and the longest matching rule wins.

export type Robots = { allows: (path: string) => boolean; delaySeconds: number };

export const NO_RULES: Robots = { allows: () => true, delaySeconds: 0 };

const NAME = "outbackconnections";

/** "/shop/*.php$" matched piece by piece, so a hostile pattern can't stall us. */
function matches(rule: string, path: string): boolean {
  const toEnd = rule.endsWith("$");
  const parts = (toEnd ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    const last = toEnd && i === parts.length - 1;
    const found = last ? path.length - parts[i].length : path.indexOf(parts[i], at);
    if (found < at || (last && !path.endsWith(parts[i]))) return false;
    at = found + parts[i].length;
  }
  return !toEnd || at === path.length;
}

export function parseRobots(text: string): Robots {
  type Group = { names: string[]; rules: { allow: boolean; path: string }[]; delay: number };
  const groups: Group[] = [];
  let open: Group | null = null;
  let naming = false;
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r\n?|\n/)) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*/, ""));
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2];
    if (key === "user-agent") {
      if (!open || !naming) groups.push((open = { names: [], rules: [], delay: 0 }));
      open.names.push(value.toLowerCase());
      naming = true;
    } else if (open && (key === "allow" || key === "disallow" || key === "crawl-delay")) {
      naming = false;
      if (key === "crawl-delay") open.delay = Math.max(open.delay, Number(value) || 0);
      else if (value) open.rules.push({ allow: key === "allow", path: value });
    }
  }
  const ours = groups.filter((g) => g.names.includes(NAME));
  const use = ours.length ? ours : groups.filter((g) => g.names.includes("*"));
  const rules = use.flatMap((g) => g.rules);
  return {
    delaySeconds: Math.max(0, ...use.map((g) => g.delay)),
    allows(path) {
      let best = { allow: true, length: -1 };
      for (const r of rules) {
        if (!matches(r.path, path)) continue;
        if (r.path.length > best.length || (r.path.length === best.length && r.allow)) best = { allow: r.allow, length: r.path.length };
      }
      return best.allow;
    },
  };
}
