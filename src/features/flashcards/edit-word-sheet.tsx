"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { EnText } from "@/components/layout/bidi-text";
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
import type { VocabItemDto } from "@/lib/types/domain";

/** Bottom sheet to correct a saved word's Arabic text. Open while `item` is set. */
export function EditWordSheet({
  item,
  onClose,
  onSaved,
}: {
  item: VocabItemDto | null;
  onClose: () => void;
  onSaved: (item: VocabItemDto) => void;
}) {
  // Keep the last word while the sheet slides away, so it does not close empty.
  const [shown, setShown] = React.useState(item);
  if (item && item !== shown) setShown(item);

  return (
    <Drawer open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent>
        {shown ? <EditWordForm key={shown.id} item={shown} onClose={onClose} onSaved={onSaved} /> : null}
      </DrawerContent>
    </Drawer>
  );
}

function EditWordForm({
  item,
  onClose,
  onSaved,
}: {
  item: VocabItemDto;
  onClose: () => void;
  onSaved: (item: VocabItemDto) => void;
}) {
  const [meaning, setMeaning] = React.useState(item.primaryMeaningAr);
  const [explanation, setExplanation] = React.useState(item.nuanceAr ?? "");
  const [tip, setTip] = React.useState(item.mnemonicAr ?? "");
  const [translations, setTranslations] = React.useState(item.examples.map((ex) => ex.meaningAr));
  const [saving, setSaving] = React.useState(false);

  // A translation can be corrected but not emptied; one that was saved empty may stay so.
  const changedExamples = item.examples
    .map((ex, idx) => ({ sentenceEn: ex.sentenceEn, saved: ex.meaningAr, meaningAr: translations[idx].trim() }))
    .filter((ex) => ex.meaningAr !== ex.saved.trim());
  const complete = meaning.trim() !== "" && changedExamples.every((ex) => ex.meaningAr !== "");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !complete) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/vocab/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryMeaningAr: meaning,
          nuanceAr: explanation,
          mnemonicAr: tip,
          examples: changedExamples.map(({ sentenceEn, meaningAr }) => ({ sentenceEn, meaningAr })),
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
      onSaved(body.item);
      onClose();
    } catch {
      toast.error("Network error. Your changes are not saved yet.");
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

      <div className="space-y-4">
        <ArabicField label="Meaning" value={meaning} onChange={setMeaning} maxLength={500} required />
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
      </div>

      <DrawerFooter className="flex-row">
        <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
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
