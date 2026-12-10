"use client";

import * as React from "react";
import { GripVerticalIcon } from "lucide-react";
import * as ResizablePrimitive from "react-resizable-panels";

import { cn } from "@/lib/utils";

function ResizablePanelGroup({
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Group>) {
  return (
    <ResizablePrimitive.Group
      data-slot="resizable-panel-group"
      className={cn("flex h-full w-full", className)}
      {...props}
    />
  );
}

function ResizablePanel({
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Panel>) {
  return <ResizablePrimitive.Panel data-slot="resizable-panel" {...props} />;
}

function ResizableHandle({
  withHandle,
  className,
  ...props
}: React.ComponentProps<typeof ResizablePrimitive.Separator> & {
  withHandle?: boolean;
}) {
  return (
    <ResizablePrimitive.Separator
      data-slot="resizable-handle"
      className={cn(
        // an 8px hit area with a 1px hairline down its centre; the grip appears on hover/focus.
        // the separator's own aria-orientation is "vertical" beside panes and "horizontal" when stacked.
        "group relative flex w-2 shrink-0 items-center justify-center bg-transparent outline-none",
        "after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-line-soft",
        "data-[separator=active]:after:bg-foreground/40",
        "focus-visible:after:bg-foreground/50",
        "[&[aria-orientation=horizontal]]:h-2 [&[aria-orientation=horizontal]]:w-full",
        "[&[aria-orientation=horizontal]]:after:inset-x-0 [&[aria-orientation=horizontal]]:after:top-1/2",
        "[&[aria-orientation=horizontal]]:after:h-px [&[aria-orientation=horizontal]]:after:w-full",
        "[&[aria-orientation=horizontal]]:after:-translate-x-0 [&[aria-orientation=horizontal]]:after:-translate-y-1/2",
        className
      )}
      {...props}
    >
      {withHandle && (
        <span className="relative z-10 flex h-5 w-3 items-center justify-center rounded-sm border border-line-soft bg-surface-1 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-60">
          <GripVerticalIcon className="size-3 text-ink-soft group-aria-[orientation=horizontal]:rotate-90" />
        </span>
      )}
    </ResizablePrimitive.Separator>
  );
}

export { ResizablePanelGroup, ResizablePanel, ResizableHandle };
