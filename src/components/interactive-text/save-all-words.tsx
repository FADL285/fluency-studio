"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookmarkPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { saveWordToReview, useIsWordSaved, type NewWord } from "@/lib/query/saved-words";

/** Adds a lesson's words to review in one tap, then leads there. Words already saved are left alone. */
export function SaveAllWords({ words }: { words: NewWord[] }) {
  const isSaved = useIsWordSaved();
  const [added, setAdded] = React.useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = React.useState(false);

  const isLoading = words.some((word) => isSaved(word.term) === undefined);
  const missing = words.filter((word) => !isSaved(word.term) && !added.has(word.term));

  const saveAll = async () => {
    setSaving(true);
    let count = 0;
    try {
      for (const word of missing) {
        // Safe to send again: the list of saved words can be missing, or a reply can get lost.
        const saved = await saveWordToReview(word, { repeatable: true });
        if (saved.status === "created") count += 1;
        setAdded((terms) => new Set(terms).add(word.term));
      }
      toast.success(
        count > 0 ? `${count} ${count === 1 ? "word" : "words"} added to your review` : "These words are in your review already",
      );
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (words.length === 0) return null;
  if (!isLoading && !saving && missing.length === 0) {
    return (
      <Link href="/vault" className={buttonVariants({ size: "lg" })}>
        Review these words
        <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    );
  }
  const Icon = saving ? Loader2 : BookmarkPlus;
  return (
    <Button size="lg" disabled={saving || isLoading} onClick={() => void saveAll()}>
      <Icon className={saving ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"} aria-hidden="true" />
      {saving
        ? "Adding…"
        : missing.length === words.length || isLoading
          ? `Add all ${words.length} words`
          : `Add the other ${missing.length}`}
    </Button>
  );
}
