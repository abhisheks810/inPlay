export const IDENTITY_PROVIDERS = ["apple", "google", "zoho"] as const;

export type IdentityProvider = (typeof IDENTITY_PROVIDERS)[number];

export type IdentityUser = {
  userId: string;
  displayName: string;
  email: string | null;
  provider: IdentityProvider | "chatgpt";
  emailVerified: boolean;
};

export type VerifiedProviderIdentity = {
  provider: IdentityProvider;
  subject: string;
  displayName: string | null;
  email: string | null;
  emailVerified: boolean;
};

export function isIdentityProvider(value: string): value is IdentityProvider {
  return IDENTITY_PROVIDERS.includes(value as IdentityProvider);
}

// Sessions use 32 random bytes encoded as unpadded base64url (43 characters).
// This checks format only; authentication still requires the stored token hash.
export function isSessionToken(value: string): boolean {
  return value.length === 43 && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function safeReturnPath(value: string | null | undefined): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const parsed = new URL(value, "https://app.local");
    // Dot-segment normalization can turn a local input into a protocol-relative
    // path when the serialized result is resolved again by the callback.
    if (parsed.origin !== "https://app.local" || parsed.pathname.startsWith("//") || parsed.pathname.startsWith("/api/auth/")) return "/";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
