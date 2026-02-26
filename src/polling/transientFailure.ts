const TRANSIENT_ERROR_CODES = new Set([
  "NETWORK_TIMEOUT",
  "ECONNRESET",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "CAPTURE_AUTH_REQUIRED",
  "CAPTURE_CHALLENGE",
]);

export function isTransientFailure(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const details = error as {
    code?: unknown;
    status?: unknown;
    message?: unknown;
    name?: unknown;
  };

  if (
    typeof details.code === "string" &&
    (TRANSIENT_ERROR_CODES.has(details.code) || details.code.startsWith("HTTP_5"))
  ) {
    return true;
  }

  if (typeof details.status === "number" && details.status >= 500) {
    return true;
  }

  if (details.name === "AbortError" || details.name === "TimeoutError") {
    return true;
  }

  if (typeof details.message === "string") {
    const message = details.message.toLowerCase();
    return (
      message.includes("timeout") ||
      message.includes("timed out") ||
      message.includes("temporar") ||
      message.includes("connection reset")
    );
  }

  return false;
}
