import { NextResponse } from "next/server";
import { deleteTutorChat, getTutorChat } from "@/lib/assistant/chats";
import { resolveRequestUser } from "@/lib/auth/session";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ chatId: string }>;
}

const notFound = () => NextResponse.json({ error: "This chat is no longer there." }, { status: 404 });

export async function GET(request: Request, { params }: RouteContext) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const chat = await getTutorChat(user.id, (await params).chatId);
  return chat ? NextResponse.json(chat) : notFound();
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return (await deleteTutorChat(user.id, (await params).chatId))
    ? NextResponse.json({ deleted: true })
    : notFound();
}
