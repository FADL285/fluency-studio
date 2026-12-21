"use client";

import * as React from "react";
import {
  HighlightActionBar,
  HighlightResultSheet,
  type HighlightActionType,
  type SelectionRect,
} from "@/components/interactive-text/highlight-action-bar";
import { WordLookupSheet } from "@/components/interactive-text/word-lookup-sheet";
import type {
  HighlightActionResponse,
  WordLookupResponse,
} from "@/lib/types/domain";
import { cn } from "@/lib/utils";

export interface InteractiveTextProps {
  text: string;
  sourceType?: string;
  sourceUrl?: string;
  className?: string;
}

interface TextSegment {
  value: string;
  isWord: boolean;
  startIndex: number;
}

const WORD_REGEX = /([A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*)/g;

function tokenizeParagraph(paragraph: string, baseOffset: number): TextSegment[] {
  const segments: TextSegment[] = [];
  let lastIndex = 0;

  for (const match of paragraph.matchAll(WORD_REGEX)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      segments.push({
        value: paragraph.slice(lastIndex, matchIndex),
        isWord: false,
        startIndex: baseOffset + lastIndex,
      });
    }
    const wordValue = match[0];
    segments.push({
      value: wordValue,
      isWord: true,
      startIndex: baseOffset + matchIndex,
    });
    lastIndex = matchIndex + wordValue.length;
  }

  if (lastIndex < paragraph.length) {
    segments.push({
      value: paragraph.slice(lastIndex),
      isWord: false,
      startIndex: baseOffset + lastIndex,
    });
  }

  return segments;
}

function extractSentenceAt(fullText: string, charIndex: number): string {
  const clamped = Math.max(0, Math.min(charIndex, fullText.length));
  let start = clamped;
  while (start > 0) {
    const prev = fullText[start - 1];
    if (prev === "." || prev === "!" || prev === "?" || prev === "\n") {
      break;
    }
    start -= 1;
  }

  let end = clamped;
  while (end < fullText.length) {
    const curr = fullText[end];
    end += 1;
    if (curr === "." || curr === "!" || curr === "?" || curr === "\n") {
      break;
    }
  }

  const sentence = fullText.slice(start, end).replace(/\s+/g, " ").trim();
  return sentence || fullText.slice(Math.max(0, clamped - 80), clamped + 80).trim();
}

function buildParagraphs(fullText: string) {
  const parts = fullText.split(/\n+/);
  const result: Array<{
    text: string;
    startOffset: number;
    tokens: TextSegment[];
  }> = [];

  let offset = 0;
  for (const para of parts) {
    const idx = fullText.indexOf(para, offset);
    const startOffset = idx >= 0 ? idx : offset;
    offset = startOffset + para.length;
    result.push({
      text: para,
      startOffset,
      tokens: tokenizeParagraph(para, startOffset),
    });
  }

  return result;
}

export function InteractiveText({
  text,
  sourceType = "interactive_reader",
  sourceUrl,
  className,
}: InteractiveTextProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  // Word Lookup Sheet state
  const [lookupOpen, setLookupOpen] = React.useState(false);
  const [activeWord, setActiveWord] = React.useState("");
  const [activeSentence, setActiveSentence] = React.useState("");
  const [lookupData, setLookupData] = React.useState<WordLookupResponse | null>(
    null,
  );
  const [lookupLoading, setLookupLoading] = React.useState(false);
  const [lookupError, setLookupError] = React.useState<string | null>(null);
  const [explainInContext, setExplainInContext] = React.useState(false);
  const lookupAbortRef = React.useRef<AbortController | null>(null);

  // Highlight Action Bar + Sheet state
  const [selectionRect, setSelectionRect] =
    React.useState<SelectionRect | null>(null);
  const [selectedPhrase, setSelectedPhrase] = React.useState("");
  const [selectedSentence, setSelectedSentence] = React.useState("");
  const [highlightOpen, setHighlightOpen] = React.useState(false);
  const [highlightAction, setHighlightAction] =
    React.useState<HighlightActionType>("ask_ai");
  const [highlightData, setHighlightData] =
    React.useState<HighlightActionResponse | null>(null);
  const [highlightLoading, setHighlightLoading] = React.useState(false);
  const [highlightError, setHighlightError] = React.useState<string | null>(
    null,
  );
  const highlightAbortRef = React.useRef<AbortController | null>(null);

  const paragraphs = React.useMemo(() => buildParagraphs(text), [text]);

  const performWordLookup = React.useCallback(
    async (word: string, sentence: string, explain = false) => {
      lookupAbortRef.current?.abort();
      const controller = new AbortController();
      lookupAbortRef.current = controller;

      setActiveWord(word);
      setActiveSentence(sentence);
      setExplainInContext(explain);
      setLookupData(null);
      setLookupError(null);
      setLookupLoading(true);
      setLookupOpen(true);

      try {
        const response = await fetch("/api/text/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            word,
            sentence,
            sourceType,
            sourceUrl: sourceUrl?.trim() || undefined,
            explainInContext: explain || undefined,
          }),
        });

        const body = (await response.json().catch(() => null)) as
          | WordLookupResponse
          | { error?: string; message?: string }
          | null;

        if (!response.ok) {
          const message =
            (body && "error" in body && body.error) ||
            (body && "message" in body && body.message) ||
            "Could not translate this word right now.";
          setLookupError(message);
          return;
        }

        setLookupData(body as WordLookupResponse);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setLookupError("Network error while looking up this word.");
      } finally {
        if (!controller.signal.aborted) {
          setLookupLoading(false);
        }
      }
    },
    [sourceType, sourceUrl],
  );

  const runHighlightAction = React.useCallback(
    async (
      action: HighlightActionType,
      phraseOverride?: string,
      sentenceOverride?: string,
      question?: string,
    ) => {
      const targetPhrase = (phraseOverride ?? selectedPhrase).trim();
      const targetSentence = (sentenceOverride ?? selectedSentence).trim();
      if (!targetPhrase) return;

      highlightAbortRef.current?.abort();
      const controller = new AbortController();
      highlightAbortRef.current = controller;

      setHighlightAction(action);
      setHighlightOpen(true);
      setHighlightError(null);
      setHighlightLoading(true);

      try {
        const response = await fetch("/api/text/highlight", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            selection: targetPhrase,
            sentence: targetSentence || targetPhrase,
            action,
            question,
            sourceType,
            sourceUrl,
          }),
        });

        const body = (await response.json().catch(() => null)) as
          | HighlightActionResponse
          | { error?: string; message?: string }
          | null;

        if (!response.ok) {
          const message =
            (body && "error" in body && body.error) ||
            (body && "message" in body && body.message) ||
            "Could not analyze this highlight right now.";
          setHighlightError(message);
          return;
        }

        setHighlightData(body as HighlightActionResponse);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setHighlightError("Network error while contacting AI coach.");
      } finally {
        if (!controller.signal.aborted) {
          setHighlightLoading(false);
        }
      }
    },
    [selectedPhrase, selectedSentence, sourceType, sourceUrl],
  );

  const evaluateSelection = React.useCallback(() => {
    if (typeof window === "undefined" || !containerRef.current) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setSelectionRect(null);
      return;
    }

    const anchorNode = selection.anchorNode;
    const focusNode = selection.focusNode;
    if (
      !anchorNode ||
      !focusNode ||
      !containerRef.current.contains(anchorNode) ||
      !containerRef.current.contains(focusNode)
    ) {
      setSelectionRect(null);
      return;
    }

    const rawText = selection.toString().replace(/\s+/g, " ").trim();
    const wordCount = rawText.split(/\s+/).filter(Boolean).length;
    if (wordCount < 2) {
      setSelectionRect(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setSelectionRect(null);
      return;
    }

    const posIndex = text.indexOf(rawText);
    const contextSentence =
      posIndex >= 0
        ? extractSentenceAt(text, posIndex)
        : rawText;

    setSelectedPhrase(rawText);
    setSelectedSentence(contextSentence);
    setSelectionRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      bottom: rect.bottom,
    });
  }, [text]);

  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleSelectionChange = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        evaluateSelection();
      }, 140);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectionRect(null);
      }
    };

    const handleScrollOrResize = () => {
      evaluateSelection();
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, { passive: true });
    window.addEventListener("resize", handleScrollOrResize, { passive: true });

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [evaluateSelection]);

  React.useEffect(() => {
    return () => {
      lookupAbortRef.current?.abort();
      highlightAbortRef.current?.abort();
    };
  }, []);

  const handleWordActivate = (word: string, startIndex: number) => {
    const selection =
      typeof window !== "undefined" ? window.getSelection() : null;
    if (selection && !selection.isCollapsed && selection.toString().trim()) {
      // User is finishing a drag-selection; do not hijack with single-word lookup
      return;
    }
    setSelectionRect(null);
    const sentence = extractSentenceAt(text, startIndex);
    void performWordLookup(word, sentence);
  };

  return (
    <>
      <div
        ref={containerRef}
        dir="ltr"
        lang="en"
        onMouseUp={() => {
          requestAnimationFrame(() => evaluateSelection());
        }}
        className={cn(
          "space-y-4 text-[1.0625rem] leading-[1.85] text-ink select-text",
          className,
        )}
      >
        {paragraphs.map((paragraph, pIndex) => (
          <p key={`${pIndex}-${paragraph.startOffset}`} className="text-pretty">
            {paragraph.tokens.map((token, tIndex) => {
              if (!token.isWord) {
                return (
                  <React.Fragment key={`${pIndex}-${tIndex}`}>
                    {token.value}
                  </React.Fragment>
                );
              }

              const isActive =
                lookupOpen &&
                activeWord.toLowerCase() === token.value.toLowerCase();

              return (
                <span
                  key={`${pIndex}-${tIndex}`}
                  role="button"
                  tabIndex={0}
                  data-word={token.value}
                  data-active={isActive ? "true" : undefined}
                  onClick={() =>
                    handleWordActivate(token.value, token.startIndex)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleWordActivate(token.value, token.startIndex);
                    } else if (event.key === " ") {
                      event.preventDefault();
                    }
                  }}
                  onKeyUp={(event) => {
                    if (event.key === " ") {
                      handleWordActivate(token.value, token.startIndex);
                    }
                  }}
                  className="interactive-word"
                >
                  {token.value}
                </span>
              );
            })}
          </p>
        ))}
      </div>

      <HighlightActionBar
        rect={selectionRect}
        onAction={(action) => {
          setSelectionRect(null);
          setHighlightData(null);
          void runHighlightAction(action);
        }}
      />

      <WordLookupSheet
        open={lookupOpen}
        onOpenChange={setLookupOpen}
        word={activeWord}
        sentence={activeSentence}
        sourceType={sourceType}
        sourceUrl={sourceUrl}
        data={lookupData}
        isLoading={lookupLoading}
        error={lookupError}
        onRetry={() =>
          performWordLookup(activeWord, activeSentence, explainInContext)
        }
        onExplainInContext={() =>
          performWordLookup(activeWord, activeSentence, true)
        }
      />

      <HighlightResultSheet
        open={highlightOpen}
        onOpenChange={setHighlightOpen}
        action={highlightAction}
        selection={selectedPhrase}
        sentence={selectedSentence}
        sourceType={sourceType}
        sourceUrl={sourceUrl}
        data={highlightData}
        isLoading={highlightLoading}
        error={highlightError}
        onRunAction={(action, question) => {
          setHighlightData(null);
          void runHighlightAction(action, selectedPhrase, selectedSentence, question);
        }}
      />
    </>
  );
}
