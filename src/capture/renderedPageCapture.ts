import { chromium } from "playwright";

export type RenderedMediaCandidate = {
  kindHint: "image" | "video" | "unknown";
  src: string;
  poster?: string;
};

export type RenderedPostCandidate = {
  stableId: string;
  text: string;
  media: RenderedMediaCandidate[];
};

export type RenderedDomSnapshot = {
  mainVisible: boolean;
  timelineVisible: boolean;
  semanticMarkers: string[];
  posts: RenderedPostCandidate[];
};

export type RenderedCapturePayload = {
  sourceUrl: string;
  finalUrl: string;
  capturedAt: string;
  html: string;
  screenshot?: {
    data: Uint8Array;
    mimeType: "image/png";
  };
  dom: RenderedDomSnapshot;
};

export class RenderedCaptureError extends Error {
  constructor(
    readonly code:
      | "CAPTURE_NAVIGATION_FAILED"
      | "CAPTURE_READINESS_FAILED"
      | "CAPTURE_SEMANTIC_INVALID"
      | "CAPTURE_AUTH_REQUIRED"
      | "CAPTURE_CHALLENGE",
    message: string,
  ) {
    super(message);
  }
}

const MAIN_SELECTOR = "main";
const TIMELINE_SELECTORS = [
  '[data-testid="primaryColumn"]',
  '[aria-label*="Timeline"]',
  '[data-testid="cellInnerDiv"]',
] as const;

const SEMANTIC_SELECTORS = [
  '[data-testid="tweetText"]',
  '[data-testid="UserName"]',
  'article[data-testid="tweet"]',
] as const;

const POST_SELECTORS = [
  'article[data-testid="tweet"]',
  '[data-testid="cellInnerDiv"] article',
  '[data-testid="primaryColumn"] article',
] as const;

function pickFirstSelector(selectors: readonly string[], html: string): string | null {
  return selectors.find((selector) => html.includes(selector.replace(/[\[\]"]+/g, ""))) ?? null;
}

export function assertRenderedCaptureReady(payload: RenderedCapturePayload): void {
  if (!payload.dom.mainVisible || !payload.dom.timelineVisible) {
    throw new RenderedCaptureError(
      "CAPTURE_READINESS_FAILED",
      "Rendered capture is missing required main/timeline visibility",
    );
  }

  if (payload.dom.semanticMarkers.length === 0) {
    throw new RenderedCaptureError(
      "CAPTURE_SEMANTIC_INVALID",
      "Rendered capture failed semantic validation for extractable timeline content",
    );
  }
}

export async function captureRenderedPage(profileUrl: string): Promise<RenderedCapturePayload> {
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    const response = await page.goto(profileUrl, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });

    if (!response || !response.ok()) {
      throw new RenderedCaptureError(
        "CAPTURE_NAVIGATION_FAILED",
        `Unable to load profile page: ${profileUrl}`,
      );
    }

    await page.locator(MAIN_SELECTOR).waitFor({ state: "visible", timeout: 15_000 });

    const html = await page.content();

    const finalUrl = page.url();

    // Heuristics: X often redirects to login/challenge flows when not authenticated.
    const lowerHtml = html.toLowerCase();
    const lowerUrl = finalUrl.toLowerCase();
    const looksLikeLogin =
      lowerUrl.includes("/i/flow/login") ||
      lowerUrl.includes("/login") ||
      lowerHtml.includes("sign in to x") ||
      lowerHtml.includes("log in") && lowerHtml.includes("password");
    if (looksLikeLogin) {
      throw new RenderedCaptureError(
        "CAPTURE_AUTH_REQUIRED",
        "Rendered capture requires authentication",
      );
    }

    const looksLikeChallenge =
      lowerHtml.includes("arkose") ||
      lowerHtml.includes("captcha") ||
      lowerHtml.includes("challenge") && lowerHtml.includes("verify");
    if (looksLikeChallenge) {
      throw new RenderedCaptureError(
        "CAPTURE_CHALLENGE",
        "Rendered capture was blocked by a challenge flow",
      );
    }
    const timelineSelector = pickFirstSelector(TIMELINE_SELECTORS, html) ?? TIMELINE_SELECTORS[0];
    await page.locator(timelineSelector).first().waitFor({ state: "visible", timeout: 15_000 });

    const dom = await page.evaluate(
      ({
        semanticSelectors,
        postSelectors,
      }: {
        semanticSelectors: string[];
        postSelectors: string[];
      }) => {
        const hasVisible = (selector: string) => {
          const element = document.querySelector(selector) as HTMLElement | null;
          if (!element) {
            return false;
          }

          return element.offsetParent !== null;
        };

        const semanticMarkers = semanticSelectors.filter((selector: string) =>
          Boolean(document.querySelector(selector)),
        );

        const postContainerSelector =
          postSelectors.find((selector: string) => Boolean(document.querySelector(selector))) ??
          postSelectors[0];

        const postElements = Array.from(document.querySelectorAll(postContainerSelector));
        const posts = postElements.map((post, index) => {
          const text = Array.from(post.querySelectorAll('[data-testid="tweetText"], div[lang]'))
            .map((node: Element) => node.textContent?.trim() ?? "")
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();

          const media = Array.from(post.querySelectorAll("img, video"))
            .map((node: Element) => {
              const tagName = node.tagName.toLowerCase();
              const src =
                node.getAttribute("src") ??
                node.getAttribute("currentSrc") ??
                node.getAttribute("data-src") ??
                "";
              const poster = node.getAttribute("poster") ?? undefined;

              return {
                kindHint: tagName === "video" ? ("video" as const) : ("image" as const),
                src,
                poster,
              };
            })
            .filter((entry) => entry.src.length > 0);

          const stableId =
            post.getAttribute("data-item-id") ??
            post.getAttribute("data-testid") ??
            `${index}:${text.slice(0, 24)}`;

          return {
            stableId,
            text,
            media,
          };
        });

        return {
          mainVisible: hasVisible("main"),
          timelineVisible: hasVisible('[data-testid="primaryColumn"]') ||
            hasVisible('[aria-label*="Timeline"]'),
          semanticMarkers,
          posts,
        };
      },
      {
        semanticSelectors: [...SEMANTIC_SELECTORS],
        postSelectors: [...POST_SELECTORS],
      },
    );

    const screenshot = await page.screenshot({ fullPage: true });

    const payload: RenderedCapturePayload = {
      sourceUrl: profileUrl,
      finalUrl,
      capturedAt: new Date().toISOString(),
      html,
      screenshot: {
        data: screenshot,
        mimeType: "image/png",
      },
      dom,
    };

    assertRenderedCaptureReady(payload);
    return payload;
  } finally {
    await browser.close();
  }
}
