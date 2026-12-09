"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { routes } from "@/lib/routes";

/** Header search: Enter opens /rent filtered by the typed city or province. */
export function SearchHeader() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const location = query.trim();
    router.push(
      routes.rent(location ? new URLSearchParams({ location }) : undefined),
    );
  };

  return (
    // action/name keep the search working as a plain GET before hydration.
    <form
      role="search"
      action={routes.rent()}
      onSubmit={submit}
      className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 rounded-full px-4 py-2 w-full"
    >
      <div className="flex items-center gap-2 border-r border-gray-300 dark:border-gray-600 pr-3 shrink-0">
        <span className="text-sm text-gray-700 dark:text-gray-300">Rent</span>
        <svg
          aria-hidden="true"
          className="w-3 h-3 text-gray-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </div>
      <input
        type="search"
        id="search-input"
        name="location"
        aria-label="Search by city or province"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="City, province..."
        className="bg-transparent text-sm text-gray-700 dark:text-gray-300 placeholder-gray-400 outline-none flex-1 min-w-0"
      />
      <button
        type="submit"
        aria-label="Search stays"
        className="shrink-0 rounded-full text-gray-500 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Search className="w-4 h-4" aria-hidden="true" />
      </button>
    </form>
  );
}
