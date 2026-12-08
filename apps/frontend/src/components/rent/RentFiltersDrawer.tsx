"use client";

import { SlidersHorizontal } from "lucide-react";
import { Drawer } from "vaul";
import { FilterSidebar, type FilterSidebarProps } from "./FilterSidebar";

interface RentFiltersDrawerProps extends Omit<FilterSidebarProps, "className"> {
  activeCount: number;
  resultCount: number;
}

/** The filter sidebar as a bottom sheet, below the desktop breakpoint. */
export function RentFiltersDrawer({
  activeCount,
  resultCount,
  ...sidebar
}: RentFiltersDrawerProps) {
  return (
    <Drawer.Root shouldScaleBackground={false}>
      <Drawer.Trigger asChild>
        <button
          type="button"
          aria-label={`Filters${activeCount ? `, ${activeCount} active` : ""}`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted lg:hidden"
        >
          <SlidersHorizontal aria-hidden="true" className="mr-2 h-4 w-4" />
          Filters
          {activeCount > 0 && (
            <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
              {activeCount}
            </span>
          )}
        </button>
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const content = event.currentTarget;
            if (content instanceof HTMLElement) {
              // A stay type with no results is a disabled checkbox: skip it.
              const control = content.querySelector<HTMLElement>(
                "button:not(:disabled), input:not(:disabled)",
              );
              (control ?? content).focus();
            }
          }}
          tabIndex={-1}
          style={{ maxHeight: "85dvh" }}
          className="fixed inset-x-0 bottom-0 z-50 mt-24 flex max-h-screen flex-col rounded-t-2xl border border-border bg-background px-4 pt-3 outline-none sm:px-6"
        >
          <div className="mx-auto mb-3 h-1.5 w-12 shrink-0 rounded-full bg-muted-foreground/30" />
          <Drawer.Title className="pb-2 text-lg font-semibold text-foreground">
            Filters
          </Drawer.Title>
          <Drawer.Description className="sr-only">
            Choose rental filters and review the matching places.
          </Drawer.Description>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-4">
            <FilterSidebar {...sidebar} />
          </div>
          <div className="sticky bottom-0 flex shrink-0 justify-end border-t border-border bg-background py-3">
            <Drawer.Close asChild>
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Show {resultCount} {resultCount === 1 ? "place" : "places"}
              </button>
            </Drawer.Close>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
