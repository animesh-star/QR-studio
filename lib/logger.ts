export function logSafeError(context: string, err: unknown, requestId?: string) {
  const message = err instanceof Error ? err.message : "Unknown error";
  // Never log tokens, passwords, or full request bodies
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      context,
      requestId: requestId ?? null,
      message: message.slice(0, 200),
    })
  );
}
