import * as React from "react";
import { cn } from "@/lib/utils";

type TextElement = "span" | "p" | "div" | "li";

export interface BidiTextProps extends React.HTMLAttributes<HTMLElement> {
  as?: TextElement;
}

/**
 * Renders Egyptian Arabic prose isolated in RTL with IBM Plex Sans Arabic
 * so mixed English terms and punctuation never scramble word order.
 */
export function ArText({
  as: Component = "span",
  className,
  style,
  children,
  ...props
}: BidiTextProps) {
  return (
    <Component
      dir="rtl"
      lang="ar-EG"
      style={{ unicodeBidi: "isolate", ...style }}
      className={cn(
        "font-arabic leading-[1.75] tracking-normal text-right",
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  );
}

/**
 * Renders English text isolated in LTR so inline English segments remain
 * visually stable inside RTL blocks or mixed UI rows.
 */
export function EnText({
  as: Component = "span",
  className,
  style,
  children,
  ...props
}: BidiTextProps) {
  return (
    <Component
      dir="ltr"
      lang="en"
      style={{ unicodeBidi: "isolate", ...style }}
      className={cn("font-sans text-left", className)}
      {...props}
    >
      {children}
    </Component>
  );
}
