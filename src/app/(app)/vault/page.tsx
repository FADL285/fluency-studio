import { VaultView, type VaultTabKey } from "@/features/flashcards/vault-view";

function normalizeTab(tab?: string): VaultTabKey {
  if (tab === "vocab" || tab === "grammar") {
    return tab;
  }
  return "review";
}

export default async function VaultPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  return <VaultView initialTab={normalizeTab(params.tab)} />;
}
