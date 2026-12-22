import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import { isDemoMode } from "@/lib/db";

function demoModeResponse() {
  return NextResponse.json(
    {
      mode: "demo",
      message: "Add DATABASE_URL to enable live authentication",
    },
    { status: 200 },
  );
}

async function handleAuthRequest(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  request: Request,
): Promise<Response> {
  if (isDemoMode()) {
    return demoModeResponse();
  }
  const handlers = toNextJsHandler(getAuth());
  return handlers[method](request);
}

export async function GET(request: Request) {
  return handleAuthRequest("GET", request);
}

export async function POST(request: Request) {
  return handleAuthRequest("POST", request);
}

export async function PATCH(request: Request) {
  return handleAuthRequest("PATCH", request);
}

export async function PUT(request: Request) {
  return handleAuthRequest("PUT", request);
}

export async function DELETE(request: Request) {
  return handleAuthRequest("DELETE", request);
}
