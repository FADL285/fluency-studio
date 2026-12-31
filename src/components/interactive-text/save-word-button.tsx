"use client";

import * as React from "react";
import { BookmarkCheck, BookmarkPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { saveWordToReview, useIsWordSaved, type NewWord } from "@/lib/query/saved-words";

interface SaveWordButtonProps extends Pick<ButtonProps, "variant" | "size" | "className"> {
  word: NewWord;
}

/**
 * Adds a word from a list to the learner's review. A word that is there already says so and can't be
 * added again: saving it twice would count as having looked it up again.
 */
export function SaveWordButton({ word, variant = "soft", size = "sm", className }: SaveWordButtonProps) {
  const [saving, setSaving] = React.useState(false);
  const [added, setAdded] = React.useState<string | null>(null);
  const inVault = useIsWordSaved()(word.term);
  const saved = inVault || added === word.term;

  const save = async () => {
    setSaving(true);
    try {
      const { status } = await saveWordToReview(word);
      setAdded(word.term);
      toast.success(status === "created" ? "Added to your review" : "Already in your review");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const Icon = saving ? Loader2 : saved ? BookmarkCheck : BookmarkPlus;
  return (
    <Button
      variant={saved ? "ghost" : variant}
      size={size}
      className={className}
      disabled={saving || saved || inVault === undefined}
      aria-label={saved ? `${word.term} is in your review` : `Add ${word.term} to review`}
      onClick={() => void save()}
    >
      <Icon
        className={saving ? "size-4 animate-spin motion-reduce:animate-none" : saved ? "size-4 text-success" : "size-4"}
        aria-hidden="true"
      />
      {saving ? "Adding…" : saved ? "In your review" : "Add to review"}
    </Button>
  );
}
