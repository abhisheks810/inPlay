export function videoErrorResponse(method: string, status: 404 | 503, message: string): Response {
  return new Response(method === "HEAD" ? null : message, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}
