import type { Action } from "@nodus/protocol";

type Target = {
  value?: string;
  node: HTMLElement;
  label: string;
  markup: string;
  link?: { href: string; target: string; parent: HTMLElement | null };
};
type Page = {
  id: string;
  href: string;
  base: string;
  targets: Map<string, Target>;
  surface: HTMLElement | null;
  poster?: HTMLButtonElement;
  short?: { video: HTMLVideoElement; src: string; muted: boolean };
  previousY?: number;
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
    findStep?: number;
    start?: "arm" | "read";
  } | null,
  privateOrigin: string,
): string {
  const state = globalThis as typeof globalThis & {
    nodusPage?: Page;
    nodusPosterPath?: string;
    nodusStarts?: WeakMap<
      HTMLVideoElement,
      { path: string; status: string; muted: boolean }
    >;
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
        action.kind !== "find" &&
        action.kind !== "scroll" &&
        action.kind !== "jump" &&
        action.kind !== "search")
    )
      return "";
    // Skip only explicitly hidden, empty placeholders with no rendered box.
    // Embedded challenges and populated sensitive fields always require takeover.
    function active(selector: string) {
      for (const node of document.querySelectorAll(selector)) {
        if (
          node instanceof HTMLIFrameElement ||
          !node.closest("[hidden]") ||
          node.getClientRects().length ||
          node.querySelector("iframe,input") ||
          (node instanceof HTMLInputElement &&
            (node.value || node === document.activeElement))
        )
          return true;
      }
      return false;
    }
    if (
      active(
        'iframe[src*="captcha" i],iframe[src*="challenges.cloudflare.com"],iframe[title*="captcha" i],[data-sitekey],.cf-turnstile,.h-captcha',
      )
    )
      return "captcha";
    if (active("input[type=password]")) return "login";
    if (
      active(
        'input[autocomplete~="one-time-code" i],input[name="otp" i],input[name="verification_code" i]',
      )
    )
      return "verification";
    if (active('input[autocomplete*="cc-" i],iframe[src*="js.stripe.com" i]'))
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
  // Match a single visible player,
  // excluding preloaded neighbors and hidden players.
  function onShorts() {
    if (
      !auto ||
      location.origin !== "https://www.youtube.com" ||
      !/^\/shorts\/[^/]+/.test(location.pathname)
    )
      return false;
    return true;
  }
  function posterPlay() {
    if (
      !onShorts() ||
      state.nodusPosterPath === location.pathname ||
      [...document.querySelectorAll("video")].some(
        (v) => !v.paused || v.played.length,
      )
    )
      return;
    const matches = [
      ...document.querySelectorAll<HTMLButtonElement>(
        "ytd-shorts button, ytd-reel-video-renderer button, #shorts-container button",
      ),
    ].filter((button) => {
      const r = button.getBoundingClientRect();
      return (
        !button.form &&
        !button.disabled &&
        !button.closest("a,[inert],[aria-disabled=true]") &&
        r.bottom > 0 &&
        r.top < innerHeight &&
        r.right > 0 &&
        r.left < innerWidth &&
        button.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        }) &&
        describe(button) === "Play"
      );
    });
    return matches.length === 1 ? matches[0] : undefined;
  }
  function currentShort() {
    if (!onShorts()) return;
    let current: HTMLVideoElement | undefined;
    for (const video of document.querySelectorAll("video")) {
      const r = video.getBoundingClientRect();
      if (
        r.width < 100 ||
        r.height < 120 ||
        r.top > innerHeight / 2 ||
        r.bottom < innerHeight / 2 ||
        r.left + r.width / 2 < 0 ||
        r.left + r.width / 2 >= innerWidth ||
        !video.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      )
        continue;
      if (current) return;
      current = video;
    }
    if (current) return current;
    // Before the first frame YouTube can hide the media behind its poster.
    // Only inspect the active reel at the viewport center, never a preload.
    const candidates = new Set<HTMLVideoElement>();
    for (const container of document.querySelectorAll(
      "ytd-reel-video-renderer, ytd-shorts #player, ytd-shorts .html5-video-player, #shorts-container #player",
    )) {
      const rect = container.getBoundingClientRect();
      if (
        rect.width < 100 ||
        rect.height < 120 ||
        rect.top > innerHeight / 2 ||
        rect.bottom < innerHeight / 2 ||
        rect.right <= 0 ||
        rect.left >= innerWidth ||
        !container.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      )
        continue;
      for (const player of container.querySelectorAll("video")) {
        if (
          !player.hasAttribute("src") &&
          !player.srcObject &&
          !player.currentSrc &&
          !player.querySelector("source")
        )
          continue;
        candidates.add(player);
      }
    }
    if (candidates.size === 1) return candidates.values().next().value;
  }
  function canStartMuted(video: HTMLVideoElement) {
    const attempt = state.nodusStarts?.get(video);
    return (
      attempt?.path === location.pathname &&
      !attempt.muted &&
      attempt.status === "playback blocked" &&
      video.paused &&
      !video.ended &&
      !video.muted &&
      !video.played.length
    );
  }
  function canStart(video: HTMLVideoElement) {
    return (
      video.paused &&
      !video.ended &&
      !video.played.length &&
      state.nodusStarts?.get(video)?.path !== location.pathname
    );
  }
  // Follow the content under the viewport center, ignoring small widgets and
  // text fields. Keep the same scroll surface even at either end of a feed.
  function scrollSurface(): HTMLElement | null {
    let node = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    while (
      node &&
      node !== document.body &&
      node !== document.documentElement
    ) {
      if (
        node instanceof HTMLElement &&
        node.clientHeight >= innerHeight * 0.5 &&
        node.clientWidth >= innerWidth * 0.22 &&
        node.scrollHeight > node.clientHeight + 1 &&
        !node.matches("textarea,select,input") &&
        !node.isContentEditable &&
        /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY)
      )
        return node;
      node = node.parentElement;
    }
    return null;
  }
  const surface =
    !action || action.kind === "find" || action.kind === "scroll"
      ? scrollSurface()
      : null;
  const height = surface?.clientHeight ?? innerHeight;
  const y = surface?.scrollTop ?? window.scrollY;
  const maxY = Math.max(
    0,
    (surface ?? document.scrollingElement ?? document.documentElement)
      .scrollHeight - height,
  );
  function move(pixels: number) {
    // A large step in a vertical snap feed should only advance one screen.
    const snap =
      surface &&
      /^(y|block|both) /.test(getComputedStyle(surface).scrollSnapType);
    const top = snap
      ? Math.sign(pixels) * Math.min(Math.abs(pixels), height)
      : pixels;
    (surface ?? window).scrollBy({ top, behavior: "instant" });
  }
  const find = action?.kind === "find" ? action : undefined;
  const step = background?.findStep ?? 0;
  const previousY = state.nodusPage?.previousY;
  if (action?.kind === "find") {
    const saved = state.nodusPage;
    if (
      !background ||
      !execute ||
      !saved ||
      saved.surface !== surface ||
      saved.id !== (step === 0 ? action.snapshotId : id) ||
      saved.href !== location.href ||
      saved.base !== document.baseURI
    )
      return "stale";
    action = null;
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
      return "stale";
    if (saved.poster && action.kind === "click" && action.ref === "e1") {
      if (!execute || currentShort() || posterPlay() !== saved.poster)
        return "stale";
      delete state.nodusPage;
      state.nodusPosterPath = location.pathname;
      saved.poster.focus({ preventScroll: true });
      if (
        currentShort() ||
        !saved.poster.isConnected ||
        describe(saved.poster) !== "Play"
      )
        return "playback";
      saved.poster.click();
      return "playback";
    }
    if (saved.short && action.kind === "click" && action.ref === "e1") {
      const { video, src, muted } = saved.short;
      if (
        !execute ||
        !auto ||
        currentShort() !== video ||
        video.currentSrc !== src ||
        !(muted ? canStartMuted(video) : canStart(video))
      )
        return "stale";
      delete state.nodusPage;
      const attempt = {
        path: location.pathname,
        status: "starting",
        muted: muted || video.muted,
      };
      state.nodusStarts ??= new WeakMap();
      state.nodusStarts.set(video, attempt);
      if (muted) video.muted = true;
      void video.play().then(
        () => {
          attempt.status = "paused";
        },
        (error: unknown) => {
          if (
            muted &&
            state.nodusStarts?.get(video) === attempt &&
            location.pathname === attempt.path &&
            video.currentSrc === src &&
            video.paused
          )
            video.muted = false;
          attempt.status =
            error instanceof DOMException && error.name === "NotAllowedError"
              ? "playback blocked"
              : "playback failed";
        },
      );
      return "playback";
    }
    // Re-resolve only automatic link navigation and link jumps. Never transfer
    // a manual approval to another node, or match a destination by text alone.
    if (
      background &&
      (action.kind === "jump" || (auto && action.kind === "click"))
    ) {
      const entry = saved.targets.get(action.ref);
      const original = entry?.link;
      if (
        entry &&
        original &&
        (!entry.node.isConnected || entry.markup !== entry.node.outerHTML)
      ) {
        const parent = original.parent;
        if (!parent?.isConnected || parent.childElementCount > 1500)
          return "stale";
        let match: HTMLAnchorElement | undefined;
        for (const child of parent.children) {
          if (
            !(child instanceof HTMLAnchorElement) ||
            child.href !== original.href ||
            child.target !== original.target ||
            !eligible(child) ||
            describe(child) !== entry.label
          )
            continue;
          if (match) return "stale";
          match = child;
        }
        if (
          !match ||
          (entry.node.isConnected && entry.node !== match) ||
          match.outerHTML.length >= 8192
        )
          return "stale";
        entry.node = match;
        entry.markup = match.outerHTML;
      }
    }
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
      if (saved.surface !== surface) return "stale";
      if (execute) move(action.pixels);
      return `Scroll ${action.pixels}px on ${location.origin}`;
    }
    const entry = saved.targets.get(action.ref);
    if (
      !entry ||
      !eligible(entry.node) ||
      describe(entry.node) !== entry.label ||
      ((action.kind === "fill" || action.kind === "press") &&
        (entry.node instanceof HTMLInputElement ||
          entry.node instanceof HTMLTextAreaElement) &&
        entry.node.value !== entry.value) ||
      entry.markup !== entry.node.outerHTML
    )
      return "stale";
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
    if (action.kind === "press") {
      if (
        background ||
        !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
      )
        return "";
      if (execute) {
        // Synthetic events only. Never call submit(), drive browser shortcuts or
        // send input to whichever element happens to be focused.
        const init = {
          key: action.key,
          code: action.key,
          bubbles: true,
          cancelable: true,
        };
        el.dispatchEvent(new KeyboardEvent("keydown", init));
        if (el.isConnected) el.dispatchEvent(new KeyboardEvent("keyup", init));
      }
      return `Send ${action.key} to ${label}\nThis may run site code or submit the current text.`;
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
  if (!document.body) return background && !background.start ? "loading" : "";
  const indexed = new Set<HTMLElement>();
  const targets = new Map<string, Target>();
  state.nodusPage = {
    id,
    href: location.href,
    base: document.baseURI,
    targets,
    surface,
  };
  let headings = 0;
  let controls = 0;
  const lines = [`snapshotId: ${id}`];
  const short = currentShort();
  const poster = short ? undefined : posterPlay();
  if (poster) {
    state.nodusPage.poster = poster;
    lines.push(`[e${++controls} button] Play current Short`);
  } else if (short) {
    const muted = canStartMuted(short);
    if (canStart(short) || muted) {
      state.nodusPage.short = { video: short, src: short.currentSrc, muted };
      if (muted) lines.push("[Short playback blocked]");
      lines.push(
        `[e${++controls} button] ${muted ? "Start Short muted" : "Play current Short"}`,
      );
    } else {
      const attempt = state.nodusStarts?.get(short);
      const status = short.ended
        ? "ended"
        : !short.paused
          ? short.readyState >= 2 && short.played.length > 0
            ? short.muted
              ? "playing muted"
              : "playing"
            : "buffering"
          : short.played.length || attempt?.path !== location.pathname
            ? "paused"
            : attempt.status;
      lines.push(`[Short ${status}]`);
    }
  } else if (onShorts() && state.nodusPosterPath === location.pathname) {
    lines.push("[Short playback unconfirmed]");
    const videos = [...document.querySelectorAll("video")];
    lines.push(
      videos.length === 0
        ? "[No video element loaded]"
        : videos.every((v) => !v.currentSrc && !v.srcObject)
          ? "[No video source loaded]"
          : "[Active player unavailable]",
    );
  }
  let length = lines.join("\n").length + 1;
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

  // Spend the reference and character budgets on this viewport first.
  // Keep off-screen controls for jumps, including a way back up the page.
  const bounds = surface?.getBoundingClientRect();
  const visible: Node[] = [];
  const below: Node[] = [];
  const above: Node[] = [];
  const range = document.createRange();
  let truncated = true;
  for (let i = 0; i < 12000; i++) {
    const node = walker.nextNode();
    if (!node) {
      truncated = false;
      break;
    }
    let rect: DOMRect;
    if (
      node instanceof HTMLElement &&
      node.matches("input,textarea,a[href],button,h1,h2,h3,h4,h5,h6")
    ) {
      rect = node.getBoundingClientRect();
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      if (node.parentElement?.closest("textarea,input")) continue;
      range.selectNodeContents(node);
      rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.right < 0 || rect.bottom < 0)
        continue;
    } else continue;
    const clipped = bounds && surface?.contains(node);
    if (rect.bottom <= (clipped ? Math.max(0, bounds.top) : 0))
      above.push(node);
    else if (
      rect.top >=
        (clipped ? Math.min(innerHeight, bounds.bottom) : innerHeight) ||
      rect.left >= innerWidth ||
      rect.right < 0
    )
      below.push(node);
    else visible.push(node);
  }
  const footer = `[scroll ${Math.round(y)}px / ${Math.round(maxY)}px]`;
  const budget = limit - footer.length - (find ? 80 : 16);
  let matched = false;
  const inView = find ? new Set(visible) : undefined;
  const needle = find?.text.trim().toLowerCase();
  for (const node of [...visible, ...below, ...above]) {
    if (length >= budget) {
      truncated = true;
      break;
    }
    if (
      node instanceof HTMLElement &&
      node.matches("input,textarea,a[href],button,h1,h2,h3,h4,h5,h6")
    ) {
      const input =
        node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement;
      if (
        node instanceof HTMLHeadingElement ? headings >= 50 : controls >= 100
      ) {
        truncated = true;
        continue;
      }
      const label = describe(node);
      if (eligible(node) && label && node.outerHTML.length < 8192) {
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
        if (length + line.length > budget) {
          truncated = true;
          continue;
        }
        if (needle && inView?.has(node) && label.toLowerCase().includes(needle))
          matched = true;
        indexed.add(node);
        targets.set(ref, {
          node,
          label,
          markup: node.outerHTML,
          link:
            node instanceof HTMLAnchorElement
              ? {
                  href: node.href,
                  target: node.target,
                  parent: node.parentElement,
                }
              : undefined,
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
    const tag = parent.closest(
      "a,button,h1,h2,h3,h4,h5,h6,li,label,[role=button],[role=link]",
    );
    const role = tag?.matches("[role=button],[role=link]")
      ? tag.getAttribute("role")
      : tag?.localName;
    const line = role ? `[${role === "a" ? "link" : role}] ${text}` : text;
    if (line.length + length > budget) truncated = true;
    if (
      needle &&
      inView?.has(node) &&
      text
        .slice(0, budget - length)
        .toLowerCase()
        .includes(needle)
    )
      matched = true;
    lines.push(line.slice(0, budget - length));
    length += line.length + 1;
  }
  if (find) {
    const status = matched
      ? "found"
      : y >= maxY - 1
        ? "end"
        : step > 0 && previousY === y
          ? "stalled"
          : step >= 3
            ? "limit"
            : null;
    if (!status) {
      state.nodusPage.previousY = y;
      move(Math.min(1500, Math.max(1, Math.floor(height * 0.8))));
      return "advanced";
    }
    lines.push(`[find ${status} after ${step} scrolls]`);
  }
  if (lines.length === 1)
    return background && !background.start ? "loading" : "";
  lines.push(footer + (truncated ? " [truncated]" : ""));
  return lines.join("\n").slice(0, limit);
}
