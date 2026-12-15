import { ProductClient } from "@/components/product-client";
import { serverProductData } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialData = await serverProductData(slug);
  return <ProductClient slug={slug} initialData={initialData} />;
}
