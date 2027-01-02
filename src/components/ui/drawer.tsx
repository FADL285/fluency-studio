"use client";

import * as React from "react";
import { Drawer as VaulDrawer } from "vaul";
import { useCloseOnBack } from "@/components/ui/use-close-on-back";
import { cn } from "@/lib/utils";

export function Drawer({
  shouldScaleBackground = false,
  ...props
}: React.ComponentProps<typeof VaulDrawer.Root> & {
  // Required, so that Back can close every sheet.
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  useCloseOnBack(props.open, () => props.onOpenChange(false));
  return (
    <VaulDrawer.Root shouldScaleBackground={shouldScaleBackground} {...props} />
  );
}

const DrawerPortal = VaulDrawer.Portal;

const DrawerOverlay = React.forwardRef<
  React.ComponentRef<typeof VaulDrawer.Overlay>,
  React.ComponentPropsWithoutRef<typeof VaulDrawer.Overlay>
>(({ className, ...props }, ref) => (
  <VaulDrawer.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]",
      className,
    )}
    {...props}
  />
));
DrawerOverlay.displayName = "DrawerOverlay";

export const DrawerContent = React.forwardRef<
  React.ComponentRef<typeof VaulDrawer.Content>,
  React.ComponentPropsWithoutRef<typeof VaulDrawer.Content>
>(({ className, children, ...props }, ref) => (
  <DrawerPortal>
    <DrawerOverlay />
    <VaulDrawer.Content
      ref={ref}
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 mx-auto mt-16 flex max-h-[88dvh] w-full max-w-2xl flex-col",
        "rounded-t-3xl border border-b-0 border-border bg-surface text-ink shadow-2xl",
        "pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]",
        className,
      )}
      {...props}
    >
      <div className="flex justify-center pt-3 pb-1.5">
        <VaulDrawer.Handle className="!h-1.5 !w-12 !rounded-full !bg-border-strong" />
      </div>
      <div className="flex-1 overflow-y-auto px-5 sm:px-6">{children}</div>
    </VaulDrawer.Content>
  </DrawerPortal>
));
DrawerContent.displayName = "DrawerContent";

export function DrawerHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col gap-1.5 pb-4 text-left", className)}
      {...props}
    />
  );
}

export const DrawerTitle = React.forwardRef<
  React.ComponentRef<typeof VaulDrawer.Title>,
  React.ComponentPropsWithoutRef<typeof VaulDrawer.Title>
>(({ className, ...props }, ref) => (
  <VaulDrawer.Title
    ref={ref}
    className={cn(
      "font-display text-xl font-semibold tracking-tight text-ink",
      className,
    )}
    {...props}
  />
));
DrawerTitle.displayName = "DrawerTitle";

export const DrawerDescription = React.forwardRef<
  React.ComponentRef<typeof VaulDrawer.Description>,
  React.ComponentPropsWithoutRef<typeof VaulDrawer.Description>
>(({ className, ...props }, ref) => (
  <VaulDrawer.Description
    ref={ref}
    className={cn("text-sm text-ink-muted leading-relaxed", className)}
    {...props}
  />
));
DrawerDescription.displayName = "DrawerDescription";

export function DrawerFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mt-4 flex flex-col gap-2 pt-3 border-t border-border", className)}
      {...props}
    />
  );
}
