"use client";

import { apiKeyClient } from "@better-auth/api-key/client";
import { createAuthClient } from "better-auth/react";

/**
 * Client-side Better Auth SDK configured with the API Key plugin.
 */
export const authClient = createAuthClient({
  plugins: [apiKeyClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
