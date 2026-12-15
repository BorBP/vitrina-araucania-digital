import { CatalogClient } from "@/components/catalog-client";
import { filtersFromRecord, serverCatalogData } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { query, filters } = filtersFromRecord(await searchParams);
  const initialData = await serverCatalogData(filters);
  return <CatalogClient initialQuery={query} initialData={initialData} />;
}
