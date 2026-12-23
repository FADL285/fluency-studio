"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EnText } from "@/components/layout/bidi-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Textarea } from "@/components/ui/textarea";
import { updateCachedVocab } from "@/lib/fsrs/offline-db";
import type { VocabItemDto } from "@/lib/types/domain";

/** Bottom sheet to correct a saved word's Arabic text. Open while `item` is set. */
export function EditWordSheet({
  item,
  onClose,
  onSaved,
}: {
  item: VocabItemDto | null;
  /** Gets the closed word: a slow save can finish after the learner opened another one. */
  onClose: (closed: VocabItemDto) => void;
  onSaved: (item: VocabItemDto) => void;
}) {
  const [saving, setSaving] = React.useState(false);
  // Keep the last word while the sheet slides away, so it does not close empty.
  const [shown, setShown] = React.useState(item);
  if (item && item !== shown) setShown(item);

  return (
    <Drawer open={item !== null} onOpenChange={(open) => !open && !saving && item && onClose(item)}>
      <DrawerContent>
        {shown ? (
          <EditWordForm
            key={shown.id}
            item={shown}
            saving={saving}
            setSaving={setSaving}
            onClose={onClose}
            onSaved={onSaved}
          />
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

function EditWordForm({
  item,
  saving,
  setSaving,
  onClose,
  onSaved,
}: {
  item: VocabItemDto;
  /** The sheet stays open while saving, so a review can't go on with the old text. */
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onClose: (closed: VocabItemDto) => void;
  onSaved: (item: VocabItemDto) => void;
}) {
  const { userId } = useStudioSession();
  const [meaning, setMeaning] = React.useState(item.primaryMeaningAr);
  const [explanation, setExplanation] = React.useState(item.nuanceAr ?? "");
  const [tip, setTip] = React.useState(item.mnemonicAr ?? "");
  const [translations, setTranslations] = React.useState(item.examples.map((ex) => ex.meaningAr));
  const [meanings, setMeanings] = React.useState(
    item.allMeanings.map((m) => ({ meaningAr: m.meaningAr, nuanceAr: m.nuanceAr ?? "" })),
  );

  // A translation can be corrected but not emptied; one that was saved empty may stay so.
  const changedExamples = item.examples
    .map((ex, idx) => ({ sentenceEn: ex.sentenceEn, saved: ex.meaningAr, meaningAr: translations[idx].trim() }))
    .filter((ex) => ex.meaningAr !== ex.saved.trim());
  // Only what the learner touched, so a list entry that repeats the main text still follows it.
  const changedMeanings = meanings.flatMap((m, index) => {
    const saved = item.allMeanings[index];
    const meaningAr = m.meaningAr !== saved.meaningAr ? m.meaningAr.trim() : undefined;
    const nuanceAr = m.nuanceAr !== (saved.nuanceAr ?? "") ? m.nuanceAr.trim() : undefined;
    return meaningAr === undefined && nuanceAr === undefined ? [] : [{ index, meaningAr, nuanceAr }];
  });
  const complete =
    // Empty while the word waits for the AI: then the rest can be saved without it.
    (meaning.trim() !== "" || meaning === item.primaryMeaningAr) &&
    changedExamples.every((ex) => ex.meaningAr !== "") &&
    changedMeanings.every((m) => m.meaningAr !== "");

  const editMeaning = (index: number, change: Partial<(typeof meanings)[number]>) =>
    setMeanings((prev) => prev.map((old, i) => (i === index ? { ...old, ...change } : old)));

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !complete) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/vocab/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          primaryMeaningAr: meaning !== item.primaryMeaningAr ? meaning : undefined,
          nuanceAr: explanation !== (item.nuanceAr ?? "") ? explanation : undefined,
          mnemonicAr: tip !== (item.mnemonicAr ?? "") ? tip : undefined,
          examples: changedExamples.map(({ sentenceEn, meaningAr }) => ({ sentenceEn, meaningAr })),
          meanings: changedMeanings,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        item?: VocabItemDto;
        error?: string;
      } | null;
      if (!response.ok || !body?.item) {
        toast.error(body?.error || "Could not save your changes.");
        return;
      }
      toast.success("Changes saved.");
      // Cards saved for offline review must show the new text too.
      void updateCachedVocab(body.item, userId ?? "demo-learner-local").catch(() => undefined);
      onSaved(body.item);
      onClose(item);
    } catch {
      toast.error("Could not reach the server. Try saving again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <DrawerHeader>
        <DrawerTitle>
          Edit <EnText>{item.term}</EnText>
        </DrawerTitle>
        <DrawerDescription>Fix the Arabic text. Your review schedule stays the same.</DrawerDescription>
      </DrawerHeader>

      {/* Locked while saving: the sheet closes after it, so text typed meanwhile would be lost. */}
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <ArabicField label="Meaning" value={meaning} onChange={setMeaning} maxLength={500} required={item.primaryMeaningAr !== ""} />
        <ArabicField
          label="Explanation"
          value={explanation}
          onChange={setExplanation}
          maxLength={4000}
          className="min-h-32"
        />
        {item.mnemonicAr ? (
          <ArabicField label="Memory tip" value={tip} onChange={setTip} maxLength={2000} />
        ) : null}
        {item.examples.map((example, idx) => (
          <ArabicField
            key={`${idx}-${example.sentenceEn}`}
            label={<EnText>{example.sentenceEn}</EnText>}
            value={translations[idx]}
            onChange={(text) =>
              setTranslations((prev) => prev.map((old, i) => (i === idx ? text : old)))
            }
            maxLength={2000}
          />
        ))}
        {item.allMeanings.length > 0 ? (
          <details>
            <summary className="cursor-pointer py-3 text-sm font-medium text-ink-muted hover:text-ink">
              All meanings ({item.allMeanings.length})
            </summary>
            <div className="mt-2 space-y-4">
              {item.allMeanings.map((saved, idx) => (
                <React.Fragment key={`${idx}-${saved.partOfSpeech}`}>
                  <ArabicField
                    label={`${idx + 1}. ${saved.partOfSpeech}: meaning`}
                    value={meanings[idx].meaningAr}
                    onChange={(meaningAr) => editMeaning(idx, { meaningAr })}
                    maxLength={500}
                  />
                  <ArabicField
                    label={`${idx + 1}. ${saved.partOfSpeech}: note`}
                    value={meanings[idx].nuanceAr}
                    onChange={(nuanceAr) => editMeaning(idx, { nuanceAr })}
                    maxLength={2000}
                  />
                </React.Fragment>
              ))}
            </div>
          </details>
        ) : null}
      </fieldset>

      <DrawerFooter className="flex-row">
        <Button type="button" variant="outline" className="flex-1" disabled={saving} onClick={() => onClose(item)}>
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={saving || !complete}>
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Save
        </Button>
      </DrawerFooter>
    </form>
  );
}

function ArabicField({
  label,
  onChange,
  className = "min-h-16",
  ...props
}: {
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-ink">{label}</span>
      <Textarea
        {...props}
        dir="rtl"
        lang="ar-EG"
        onChange={(event) => onChange(event.target.value)}
        className={`font-arabic ${className}`}
      />
    </label>
  );
}
