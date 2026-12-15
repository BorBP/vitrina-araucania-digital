import { HomeClient } from "@/components/home-client";
import { serverHomeData } from "@/lib/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { data, userId } = await serverHomeData();
  return <HomeClient initialData={data} initialUserId={userId} />;
}
