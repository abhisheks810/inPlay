// Response.redirect() has immutable headers. Construct the redirect with the
// cookie already present so both sign-in and sign-out can update the session.
export function sessionRedirect(destination: URL, cookie: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      location: destination.toString(),
      "set-cookie": cookie,
      "cache-control": "no-store",
    },
  });
}
