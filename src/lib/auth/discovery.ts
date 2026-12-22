import "server-only";
import { isDatabaseConfigured } from "@/lib/db";
import { getAuth, oauthScopes } from "./auth";

export async function discovery(request: Request) {
  if (isDatabaseConfigured()) {
    const response = await getAuth().handler(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  const { origin, pathname } = new URL(request.url);
  const auth = `${origin}/api/auth`;
  const metadata = pathname.startsWith("/.well-known/oauth-protected-resource") ? {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp:tools"],
  } : {
    issuer: origin,
    authorization_endpoint: `${auth}/oauth2/authorize`,
    token_endpoint: `${auth}/oauth2/token`,
    registration_endpoint: `${auth}/oauth2/register`,
    jwks_uri: `${auth}/jwks`,
    response_types_supported: ["code"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["EdDSA"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: oauthScopes,
  };
  return Response.json(metadata, { headers: { "Cache-Control": "no-store" } });
}
