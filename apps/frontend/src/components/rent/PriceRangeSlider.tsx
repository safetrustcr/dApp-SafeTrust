"use client";

import { useEffect, useRef, useState } from "react";
import { formatPrice } from "./format-price";

interface PriceRangeSliderProps {
  /** The committed range from the URL. */
  min: number;
  max: number;
  bounds: { min: number; max: number; step: number };
  /** The rates being filtered, drawn as a histogram behind the rail. */
  prices: number[];
  /** "per night", "per month", or a note for a mix of both. */
  unit: string;
  onChange: (range: { min: number; max: number }) => void;
}

const COMMIT_DELAY_MS = 150;
const BINS = 20;

/**
 * Two native range inputs on one rail. The handles move on local state and
 * commit once they settle: the filters live in the URL, which updates too
 * slowly for a handle to follow the pointer.
 */
export function PriceRangeSlider({
  min: committedMin,
  max: committedMax,
  bounds,
  prices,
  unit,
  onChange,
}: PriceRangeSliderProps) {
  const [{ min, max }, setDraft] = useState({
    min: committedMin,
    max: committedMax,
  });
  const pendingCommit = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The range the pending commit will send; read when the timer fires.
  const pendingValue = useRef<{ min: number; max: number } | null>(null);
  // The last range this slider sent, to tell its own URL updates from others.
  const lastSent = useRef<{ min: number; max: number } | null>(null);
  // Commit through the latest onChange, so it builds on the latest filters.
  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestOnChange.current = onChange;
  }, [onChange]);

  // What the effect below last saw, to tell a bounds change from navigation.
  const lastBounds = useRef({ min: bounds.min, max: bounds.max });
  const lastCommitted = useRef({ min: committedMin, max: committedMax });

  // The URL wins when it changes for another reason, like Clear all or Back:
  // a change still waiting to commit is dropped, or it would overwrite the
  // restored range. Our own earlier commit landing keeps the newer move.
  useEffect(() => {
    const prevBounds = lastBounds.current;
    const prevCommitted = lastCommitted.current;
    lastBounds.current = { min: bounds.min, max: bounds.max };
    lastCommitted.current = { min: committedMin, max: committedMax };

    // Load more can widen the bounds; an open end then follows its edge
    // although the URL did not change. Keep a pending move, rebased.
    const follows = (prev: number, value: number, prevEdge: number, edge: number) =>
      value === prev || (prev === prevEdge && value === edge);
    const boundsMoved =
      prevBounds.min !== bounds.min || prevBounds.max !== bounds.max;
    if (
      boundsMoved &&
      follows(prevCommitted.min, committedMin, prevBounds.min, bounds.min) &&
      follows(prevCommitted.max, committedMax, prevBounds.max, bounds.max)
    ) {
      const pending = pendingValue.current;
      if (pendingCommit.current !== null && pending !== null) {
        const max =
          pending.max >= prevBounds.max ? bounds.max : Math.min(pending.max, bounds.max);
        const lowest =
          pending.min <= prevBounds.min ? bounds.min : Math.max(pending.min, bounds.min);
        const rebased = { min: Math.min(lowest, max), max };
        pendingValue.current = rebased;
        setDraft(rebased);
      } else if (lastSent.current === null) {
        setDraft({ min: committedMin, max: committedMax });
      }
      return;
    }

    const sent = lastSent.current;
    const ownCommit =
      sent !== null && sent.min === committedMin && sent.max === committedMax;
    if (pendingCommit.current !== null) {
      if (ownCommit) return;
      clearTimeout(pendingCommit.current);
      pendingCommit.current = null;
      pendingValue.current = null;
    }
    lastSent.current = null;
    setDraft({ min: committedMin, max: committedMax });
  }, [committedMin, committedMax, bounds.min, bounds.max]);

  useEffect(
    () => () => {
      if (pendingCommit.current !== null) clearTimeout(pendingCommit.current);
    },
    [],
  );

  const move = (next: { min: number; max: number }) => {
    setDraft(next);
    pendingValue.current = next;
    if (pendingCommit.current !== null) clearTimeout(pendingCommit.current);
    pendingCommit.current = setTimeout(() => {
      const value = pendingValue.current ?? next;
      pendingCommit.current = null;
      pendingValue.current = null;
      lastSent.current = value;
      latestOnChange.current(value);
    }, COMMIT_DELAY_MS);
  };

  const span = bounds.max - bounds.min || 1;
  const percent = (value: number) => ((value - bounds.min) / span) * 100;
  const binWidth = span / BINS;
  const histogram = Array.from({ length: BINS }, () => 0);
  for (const price of prices) {
    const bin = Math.floor((price - bounds.min) / binWidth);
    histogram[Math.min(BINS - 1, Math.max(0, bin))] += 1;
  }
  const tallest = Math.max(...histogram, 1);

  return (
    <div data-vaul-no-drag="">
      <p className="mb-3 mt-1 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">
          {formatPrice(min)} – {formatPrice(max)}
          {max === bounds.max ? "+" : ""}
        </span>
        <span className="block text-xs">{unit}</span>
      </p>
      <div aria-hidden="true" className="flex h-12 items-end gap-0.5">
        {histogram.map((count, index) => {
          const binStart = bounds.min + index * binWidth;
          const inRange = binStart + binWidth > min && binStart <= max;
          return (
            <span
              key={index}
              style={{
                height: count ? `${(count / tallest) * 100}%` : undefined,
              }}
              className={`min-h-0.5 flex-1 rounded-t-sm ${
                inRange ? "bg-primary/40" : "bg-muted"
              }`}
            />
          );
        })}
      </div>

      <div className="relative h-6 touch-pan-y">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `${percent(min)}%`, right: `${100 - percent(max)}%` }}
        />
        <input
          type="range"
          aria-label="Minimum price"
          aria-valuetext={formatPrice(min)}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          value={min}
          onChange={(event) => {
            const value = Number(event.target.value);
            // Overlapping handles: moving right raises the maximum instead.
            move(
              min === max && value > max
                ? { min, max: value }
                : { min: Math.min(value, max), max },
            );
          }}
          className="price-range-input"
        />
        <input
          type="range"
          aria-label="Maximum price"
          aria-valuetext={formatPrice(max)}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          value={max}
          onChange={(event) => {
            const value = Number(event.target.value);
            // Overlapping handles: this one is on top, so moving left lowers
            // the minimum. Otherwise the minimum could not be reached.
            move(
              min === max && value < min
                ? { min: value, max }
                : { min, max: Math.max(value, min) },
            );
          }}
          className="price-range-input"
        />
      </div>
    </div>
  );
}
