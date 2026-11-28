import { permanentRedirect } from "next/navigation";

export default async function LegacyArtisan({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  permanentRedirect("/locales/" + encodeURIComponent(id));
}
