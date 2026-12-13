"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { apiKeyClient } from "@better-auth/api-key/client";
import { createAuthClient } from "better-auth/react";

/**
 * Client-side Better Auth SDK configured with the API Key plugin.
 */
export const authClient = createAuthClient({
  plugins: [apiKeyClient(), oauthProviderClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
