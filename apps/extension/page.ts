import type { Action } from "@nodus/protocol";

type Target = {
  value?: string;
  node: HTMLElement;
  label: string;
  markup: string;
};
type Page = {
  id: string;
  href: string;
  base: string;
  targets: Map<string, Target>;
};

// Self-contained for scripting.executeScript. Element identities stay in the isolated world.
export function page(
  id: string,
  limit: number,
  action: Action | null,
  execute: boolean,
  background: {
    anchor: string;
    deadline: number;
    origin?: string;
    acrossSites?: boolean;
    start?: "arm" | "read";
  } | null,
  privateOrigin: string,
): string {
  const state = globalThis as typeof globalThis & {
    nodusPage?: Page;
    nodusAnchor?: { id: string; href: string };
  };
  if (
    location.origin === privateOrigin ||
    !["http:", "https:"].includes(location.protocol)
  )
    return "";
  function web(url: URL) {
    return (
      url.protocol === "https:" &&
      url.origin !== privateOrigin &&
      !url.username &&
      !url.password &&
      !url.port &&
      /[.][a-z]{2,}$/i.test(url.hostname) &&
      !/[.](localhost|local|internal|lan|home)$/i.test(url.hostname)
    );
  }
  const auto = background?.acrossSites;
  if (background) {
    if (auto && !web(new URL(location.href))) return "";
    if (
      Date.now() >= background.deadline ||
      (background.origin && background.origin !== location.origin) ||
      (background.start
        ? action !== null || document.visibilityState !== "visible"
        : !auto &&
          !background.origin &&
          (state.nodusAnchor?.id !== background.anchor ||
            state.nodusAnchor.href !== location.href)) ||
      (action &&
        !auto &&
        action.kind !== "scroll" &&
        action.kind !== "jump" &&
        action.kind !== "search")
    )
      return "";
    if (
      document.querySelector(
        'iframe[src*="captcha" i],iframe[src*="challenges.cloudflare.com"],iframe[title*="captcha" i],[data-sitekey],.cf-turnstile,.h-captcha',
      )
    )
      return "captcha";
    if (document.querySelector("input[type=password]")) return "login";
    if (
      document.querySelector(
        'input[autocomplete~="one-time-code" i],input[name="otp" i],input[name="verification_code" i]',
      )
    )
      return "verification";
    if (
      document.querySelector(
        'input[autocomplete*="cc-" i],iframe[src*="js.stripe.com" i]',
      )
    )
      return "payment";
    if (background.start) {
      state.nodusAnchor = { id: background.anchor, href: location.href };
      if (background.start === "arm") return "armed";
    }
  } else if (document.visibilityState !== "visible") return "";
  else if (!action) state.nodusAnchor = { id, href: location.href };
  function permitted(url: string) {
    try {
      const dest = new URL(url);
      return dest.origin === location.origin &&
        dest.protocol === location.protocol &&
        !dest.username &&
        !dest.password
        ? dest.href
        : "";
    } catch {
      return "";
    }
  }
  function link(node: HTMLAnchorElement) {
    if (!node.hasAttribute("href") || node.href.length > 2048) return "";
    const local = permitted(node.href);
    if (local) return local;
    try {
      const url = new URL(node.href);
      if (url.protocol === "https:" && !url.username && !url.password)
        return url.href;
    } catch {}
    return "";
  }
  function describe(node: HTMLElement) {
    const input =
      node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
    const source = input ? node.labels?.[0] : node;
    // Inner text respects display:none. Ignore containers with private descendants.
    let visible = "";
    if (
      source?.checkVisibility() &&
      !source.querySelector(
        "textarea,[hidden],[aria-hidden=true],[contenteditable],script,style",
      )
    ) {
      // biome-ignore lint/performance/useDomNodeTextContent: exclude non-rendered descendants.
      visible = source.innerText;
    }
    return (
      visible ||
      node.getAttribute("aria-label") ||
      (input ? node.placeholder : "")
    )
      ?.replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
  }
  function eligible(el: HTMLElement) {
    if (
      !el.isConnected ||
      el.closest(
        "[inert],[hidden],[aria-hidden=true],[aria-disabled=true],[contenteditable]",
      ) ||
      el.matches(":disabled") ||
      !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    )
      return false;
    if (el instanceof HTMLHeadingElement)
      return (
        el.childElementCount === 0 &&
        (el.textContent?.length ?? 0) <= 160 &&
        el.getBoundingClientRect().bottom >= 0
      );
    if (el instanceof HTMLAnchorElement)
      return (
        !!link(el) &&
        !el.hasAttribute("download") &&
        (!el.target || el.target === "_self" || el.target === "_blank")
      );
    if (el instanceof HTMLButtonElement)
      return el.type === "button" || (!el.form && el.type !== "reset");
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      return (
        !el.readOnly &&
        (el instanceof HTMLTextAreaElement ||
          ["text", "search"].includes(el.type)) &&
        ["", "off", "on"].includes(el.autocomplete) &&
        !/pass(word|code)?|otp|token|pin\b|payment|card|cvc|cvv|secret|verification/i.test(
          [
            el.name,
            el.id,
            el.placeholder,
            el.getAttribute("aria-label"),
            el.labels?.[0]?.textContent,
          ].join(" "),
        )
      );
    }
    return false;
  }
  if (action) {
    const saved = state.nodusPage;
    if (
      !saved ||
      saved.id !== id ||
      action.snapshotId !== id ||
      location.href !== saved.href ||
      saved.base !== document.baseURI
    )
      return "";
    // Preserve the live snapshot for manual preview if an action needs review.
    if (auto && (action.kind === "click" || action.kind === "navigate")) {
      const target =
        action.kind === "click" ? saved.targets.get(action.ref) : undefined;
      if (
        action.kind === "click" &&
        !(target?.node instanceof HTMLAnchorElement)
      )
        return "review";
      const href =
        action.kind === "navigate"
          ? permitted(action.url)
          : target?.node instanceof HTMLAnchorElement
            ? link(target.node)
            : "";
      if (!href) return "review";
      const url = new URL(href);
      if (
        !web(url) ||
        (action.kind === "navigate" &&
          (url.pathname !== "/" || url.search || url.hash))
      )
        return "review";
      let intent: string;
      try {
        intent = decodeURIComponent(url.href) + " " + (target?.label ?? "");
      } catch {
        return "review";
      }
      if (
        /checkout|cart|buy|order|pay|delete|remove|unsubscribe|sign.?out|logout|login|sign.?in|auth|confirm|accept|submit|send|subscribe|transfer|purchase|approve|account|settings|token|cancel|download|redeem|register|consent|invite|password|reset|action=|redirect/i.test(
          intent,
        )
      )
        return "review";
    }
    if (execute) delete state.nodusPage;
    if (action.kind === "search") {
      if (
        !auto &&
        !["https://google.com", "https://www.google.com"].includes(
          location.origin,
        )
      )
        return "";
      const amazon =
        auto && ["www.amazon.in", "amazon.in"].includes(location.hostname);
      const flipkart = auto && location.hostname === "www.flipkart.com";
      const dest = amazon
        ? new URL("/s", location.origin)
        : flipkart
          ? new URL("/search", location.origin)
          : new URL("https://www.google.com/search");
      dest.searchParams.set(amazon ? "k" : "q", action.query);
      if (execute) location.assign(dest.href);
      return (
        "Send this search to " +
        dest.hostname +
        ": " +
        JSON.stringify(action.query)
      );
    }
    if (action.kind === "navigate") {
      const dest = permitted(action.url);
      if (!dest) return "";
      if (execute) location.assign(dest);
      return `Navigate to ${dest}`;
    }
    if (action.kind === "scroll") {
      if (execute) window.scrollBy(0, action.pixels);
      return `Scroll ${action.pixels}px on ${location.origin}`;
    }
    const entry = saved.targets.get(action.ref);
    if (
      !entry ||
      !eligible(entry.node) ||
      describe(entry.node) !== entry.label ||
      (action.kind === "fill" &&
        (entry.node instanceof HTMLInputElement ||
          entry.node instanceof HTMLTextAreaElement) &&
        entry.node.value !== entry.value) ||
      entry.markup !== entry.node.outerHTML
    )
      return background && (auto || action.kind === "jump") ? "stale" : "";
    const el = entry.node;
    const label = `${location.origin} • ${action.ref} • ${entry.label}`;
    if (action.kind === "jump") {
      if (execute)
        el.scrollIntoView({
          block: "start",
          inline: "nearest",
          behavior: "instant",
        });
      return `Scroll to ${label} without activating it`;
    }
    if (action.kind === "fill") {
      if (
        !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
      )
        return "";
      if (el.maxLength >= 0 && action.value.length > el.maxLength) return "";
      const occupied = el.value.length > 0;
      if (execute) {
        const proto =
          el instanceof HTMLInputElement
            ? HTMLInputElement.prototype
            : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(
          el,
          action.value,
        );
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return `${occupied ? "Overwrite existing text in" : "Enter text in"} ${label}\nWith: ${JSON.stringify(action.value)}`;
    }
    if (el instanceof HTMLAnchorElement) {
      const dest = link(el);
      if (!dest) return "";
      const external = new URL(dest).origin !== location.origin;
      if (execute) location.assign(dest);
      return external
        ? `Leave ${location.origin} in the boxed tab?\nDestination: ${dest}\nSingle-site access ends on navigation.`
        : `Follow ${label}\n${dest}`;
    }
    if (!(el instanceof HTMLButtonElement)) return "";
    if (execute) el.click();
    return `Click ${label}\nThis can run website code immediately.`;
  }
  const indexed = new Set<HTMLElement>();
  const targets = new Map<string, Target>();
  state.nodusPage = {
    id,
    href: location.href,
    base: document.baseURI,
    targets,
  };
  let headings = 0;
  let controls = 0;
  const lines = [`snapshotId: ${id}`];
  let length = lines[0].length + 1;
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT;
        if (
          node.matches(
            "script,style,noscript,template,iframe,object,embed,select,[contenteditable],[role=textbox],[hidden],[inert],[aria-hidden=true]",
          )
        )
          return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(node);
        return style.display === "none" ||
          style.visibility !== "visible" ||
          style.opacity === "0" ||
          style.contentVisibility === "hidden"
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  for (let i = 0; i < 12000 && length < limit; i++) {
    const node = walker.nextNode();
    if (!node) break;
    if (
      node instanceof HTMLElement &&
      node.matches("input,textarea,a[href],button,h1,h2,h3,h4,h5,h6")
    ) {
      const input =
        node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
      const label = describe(node);
      if (
        eligible(node) &&
        label &&
        (node instanceof HTMLHeadingElement ? headings < 50 : controls < 100) &&
        node.outerHTML.length < 8192
      ) {
        const heading = node instanceof HTMLHeadingElement;
        const ref = heading ? `s${++headings}` : `e${++controls}`;
        const role = heading
          ? node.localName
          : input
            ? "textbox"
            : node instanceof HTMLAnchorElement
              ? "link"
              : "button";
        const external =
          node instanceof HTMLAnchorElement && !permitted(node.href)
            ? " → " + new URL(node.href).origin
            : "";
        const line = `[${ref} ${role}] ${label}${external}`;
        if (length + line.length > limit) break;
        indexed.add(node);
        targets.set(ref, {
          node,
          label,
          markup: node.outerHTML,
          value: input ? node.value : undefined,
        });
        lines.push(line);
        length += line.length + 1;
      }
      continue;
    }
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const text = node.textContent?.slice(0, limit).replace(/\s+/g, " ").trim();
    const parent = node.parentElement;
    if (
      !text ||
      !parent ||
      parent.isContentEditable ||
      parent.closest("textarea,input") ||
      indexed.has(
        parent.closest("a[href],button,h1,h2,h3,h4,h5,h6") as HTMLElement,
      )
    )
      continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.right < 0 || rect.bottom < 0)
      continue;
    const tag = parent.closest(
      "a,button,h1,h2,h3,h4,h5,h6,li,label,[role=button],[role=link]",
    );
    const role = tag?.matches("[role=button],[role=link]")
      ? tag.getAttribute("role")
      : tag?.localName;
    const line = role ? `[${role === "a" ? "link" : role}] ${text}` : text;
    lines.push(line);
    length += line.length + 1;
  }
  return lines.length === 1 ? "" : lines.join("\n").slice(0, limit);
}
