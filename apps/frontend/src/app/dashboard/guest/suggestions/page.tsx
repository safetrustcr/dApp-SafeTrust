import { redirect } from 'next/navigation';
import { routes } from '@/lib/routes';

/** Suggestions is a public page outside the dashboard now; keep old links working. */
export default async function LegacySuggestionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of [value ?? []].flat()) query.append(key, item);
  }
  redirect(routes.suggestions(query));
}
