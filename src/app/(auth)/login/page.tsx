import * as React from "react";
import { authMode } from "@/lib/auth/mode";
import LoginClient from "./login-client";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginClient {...authMode()} />;
}
