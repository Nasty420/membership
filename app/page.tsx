import { LandingPageContent, type LandingContent } from "@/components/LandingPageContent";
import { PublicSiteShell } from "@/components/PublicSiteShell";
import { supabaseAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LandingPage() {
  const [content, organization, grandMasters] = await Promise.all([
    supabaseAdmin()
      .from("landing_page_content")
      .select("id, content_type, title, body, image_url, action_label, action_href")
      .eq("is_active", true)
      .order("sort_order")
      .order("created_at", { ascending: false }),
    supabaseAdmin().from("organization_settings").select("name, logo_url, support_email, support_phone, support_message").eq("id", true).maybeSingle(),
    supabaseAdmin().from("grand_masters").select("id, name, position, active_from, inactive_on, description, image_url").eq("is_active", true).order("sort_order").order("created_at", { ascending: false }),
  ]);

  return <PublicSiteShell organization={organization.data ?? undefined}><LandingPageContent content={(content.data ?? []) as LandingContent[]} grandMasters={grandMasters.data ?? []} /></PublicSiteShell>;
}
