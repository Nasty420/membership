import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { supabaseAdmin } from "@/lib/supabase/server";

const catalogTables = {
  level: "membership_levels",
  position: "positions",
  branch: "branches",
  benefit: "benefits",
  donationMethod: "donation_methods",
} as const;

type CatalogType = keyof typeof catalogTables;

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const supabase = supabaseAdmin();
  const [levels, positions, branches, benefits, levelBenefits, donationMethods, visibility, announcements, landingContent, organization, grandMasters] = await Promise.all([
    supabase.from("membership_levels").select("id, name, description, sort_order").order("sort_order").order("name"),
    supabase.from("positions").select("id, name, sort_order").order("sort_order").order("name"),
    supabase.from("branches").select("id, name").order("name"),
    supabase.from("benefits").select("id, name, description").order("name"),
    supabase.from("membership_level_benefits").select("membership_level_id, benefit_id"),
    supabase.from("donation_methods").select("id, name, instructions, is_active").order("name"),
    supabase.from("dashboard_visibility_settings").select("key, visible").order("key"),
    supabase
      .from("announcements")
      .select("id, title, body, audience, audience_ref_id, is_active, published_at")
      .order("published_at", { ascending: false })
      .limit(50),
    supabase
      .from("landing_page_content")
      .select("id, content_type, title, body, image_url, action_label, action_href, sort_order, is_active")
      .order("sort_order")
      .order("created_at", { ascending: false }),
    supabase.from("organization_settings").select("name, logo_url, support_email, support_phone, support_message").eq("id", true).maybeSingle(),
    supabase.from("grand_masters").select("id, name, position, active_from, inactive_on, description, image_url, sort_order, is_active").order("sort_order").order("created_at", { ascending: false }),
  ]);

  const errors = [levels.error, positions.error, branches.error, benefits.error, levelBenefits.error, donationMethods.error, visibility.error, announcements.error, landingContent.error, organization.error, grandMasters.error];
  const firstError = errors.find(Boolean);
  if (firstError) return NextResponse.json({ error: firstError.message }, { status: 500 });

  return NextResponse.json({
    levels: levels.data ?? [],
    positions: positions.data ?? [],
    branches: branches.data ?? [],
    benefits: benefits.data ?? [],
    levelBenefits: levelBenefits.data ?? [],
    donationMethods: donationMethods.data ?? [],
    visibility: visibility.data ?? [],
    announcements: announcements.data ?? [],
    landingContent: landingContent.data ?? [],
    organization: organization.data ?? { name: "Membership Portal", logo_url: null, support_email: null, support_phone: null, support_message: null },
    grandMasters: grandMasters.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (!body?.action) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const supabase = supabaseAdmin();

  if (body.action === "updateOrganization") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const logoUrl = typeof body.logoUrl === "string" ? body.logoUrl.trim() || null : null;
    const supportEmail = typeof body.supportEmail === "string" ? body.supportEmail.trim() || null : null;
    const supportPhone = typeof body.supportPhone === "string" ? body.supportPhone.trim() || null : null;
    const supportMessage = typeof body.supportMessage === "string" ? body.supportMessage.trim() || null : null;
    if (name.length < 2 || name.length > 120) return NextResponse.json({ error: "Organization name must be between 2 and 120 characters." }, { status: 400 });
    if (supportEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail) || supportEmail.length > 254)) return NextResponse.json({ error: "Enter a valid support email address." }, { status: 400 });
    if (supportPhone && (supportPhone.length < 3 || supportPhone.length > 40)) return NextResponse.json({ error: "Support phone must be between 3 and 40 characters." }, { status: 400 });
    if (supportMessage && supportMessage.length > 500) return NextResponse.json({ error: "Support message must be 500 characters or fewer." }, { status: 400 });
    if (logoUrl && !logoUrl.includes("/storage/v1/object/public/organization-media/")) {
      return NextResponse.json({ error: "Upload the logo using the image picker." }, { status: 400 });
    }
    const { error } = await supabase.from("organization_settings").upsert({ id: true, name, logo_url: logoUrl, support_email: supportEmail, support_phone: supportPhone, support_message: supportMessage, updated_by: admin.adminId });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "createCatalog") {
    const type = body.type as CatalogType;
    const table = catalogTables[type];
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!table || !name) return NextResponse.json({ error: "A type and name are required." }, { status: 400 });

    const values: Record<string, unknown> = { name };
    if (type === "level") {
      values.description = typeof body.description === "string" ? body.description.trim() || null : null;
      values.sort_order = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
    }
    if (type === "position") values.sort_order = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
    if (type === "benefit") values.description = typeof body.description === "string" ? body.description.trim() || null : null;
    if (type === "donationMethod") {
      values.instructions = typeof body.instructions === "string" ? body.instructions.trim() || null : null;
      values.is_active = true;
    }

    const { data, error } = await supabase.from(table).insert(values).select().single();
    if (error) return NextResponse.json({ error: error.code === "23505" ? "That record already exists." : error.message }, { status: 400 });
    return NextResponse.json({ ok: true, record: data });
  }

  if (body.action === "updateCatalog") {
    const type = body.type as CatalogType;
    const table = catalogTables[type];
    const id = typeof body.id === "string" ? body.id : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!table || !id || !name) return NextResponse.json({ error: "A type, name, and record are required." }, { status: 400 });
    const values: Record<string, unknown> = { name };
    if (type === "level" || type === "benefit") values.description = typeof body.description === "string" ? body.description.trim() || null : null;
    if ((type === "level" || type === "position") && body.sortOrder !== undefined) values.sort_order = Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0;
    if (type === "donationMethod") {
      values.instructions = typeof body.instructions === "string" ? body.instructions.trim() || null : null;
      if (typeof body.isActive === "boolean") values.is_active = body.isActive;
    }
    const { error } = await supabase.from(table).update(values).eq("id", id);
    if (error) return NextResponse.json({ error: error.code === "23505" ? "That name already exists." : error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "deleteCatalog") {
    const type = body.type as CatalogType;
    const table = catalogTables[type];
    const id = typeof body.id === "string" ? body.id : "";
    if (!table || !id) return NextResponse.json({ error: "A type and record are required." }, { status: 400 });
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) return NextResponse.json({ error: "This record is still in use and cannot be deleted." }, { status: 409 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "createAnnouncement") {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const audience = body.audience;
    const audienceRefId = typeof body.audienceRefId === "string" && body.audienceRefId ? body.audienceRefId : null;
    if (!title || !message || !["all", "level", "branch"].includes(audience)) {
      return NextResponse.json({ error: "Title, message, and audience are required." }, { status: 400 });
    }
    if (audience !== "all" && !audienceRefId) {
      return NextResponse.json({ error: "Select the target level or branch." }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("announcements")
      .insert({ title, body: message, audience, audience_ref_id: audienceRefId, created_by: admin.adminId })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, record: data });
  }

  if (body.action === "updateAnnouncement") {
    const id = typeof body.id === "string" ? body.id : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const audience = body.audience;
    const audienceRefId = typeof body.audienceRefId === "string" && body.audienceRefId ? body.audienceRefId : null;
    if (!id || !title || !message || !["all", "level", "branch"].includes(audience) || (audience !== "all" && !audienceRefId)) return NextResponse.json({ error: "Title, message, and audience are required." }, { status: 400 });
    const { error } = await supabase.from("announcements").update({ title, body: message, audience, audience_ref_id: audienceRefId }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "deleteAnnouncement") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "An announcement is required." }, { status: 400 });
    const { error } = await supabase.from("announcements").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setLevelBenefit") {
    if (typeof body.levelId !== "string" || typeof body.benefitId !== "string" || typeof body.assigned !== "boolean") {
      return NextResponse.json({ error: "Invalid benefit assignment." }, { status: 400 });
    }
    const query = body.assigned
      ? supabase.from("membership_level_benefits").upsert({ membership_level_id: body.levelId, benefit_id: body.benefitId })
      : supabase.from("membership_level_benefits").delete().eq("membership_level_id", body.levelId).eq("benefit_id", body.benefitId);
    const { error } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "createLandingContent") {
    const contentType = body.contentType;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() || null : null;
    if (!title || !["banner", "member_photo", "flyer", "feature_card"].includes(contentType)) {
      return NextResponse.json({ error: "Content type and title are required." }, { status: 400 });
    }
    if ((contentType === "banner" || contentType === "member_photo" || contentType === "flyer") && !imageUrl) {
      return NextResponse.json({ error: "Choose an image with the image picker for banners, photos, and flyers." }, { status: 400 });
    }
    if (imageUrl && !imageUrl.includes("/storage/v1/object/public/organization-media/")) {
      return NextResponse.json({ error: "Upload images using the image picker." }, { status: 400 });
    }
    const { data, error } = await supabase
      .from("landing_page_content")
      .insert({
        content_type: contentType,
        title,
        body: typeof body.message === "string" ? body.message.trim() || null : null,
        image_url: imageUrl,
        action_label: typeof body.actionLabel === "string" ? body.actionLabel.trim() || null : null,
        action_href: typeof body.actionHref === "string" ? body.actionHref.trim() || null : null,
        sort_order: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
        created_by: admin.adminId,
      })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, record: data });
  }

  if (body.action === "updateLandingContent") {
    const id = typeof body.id === "string" ? body.id : "";
    const contentType = body.contentType;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() || null : null;
    if (!id || !title || !["banner", "member_photo", "flyer", "feature_card"].includes(contentType)) {
      return NextResponse.json({ error: "Content type and title are required." }, { status: 400 });
    }
    if ((contentType === "banner" || contentType === "member_photo" || contentType === "flyer") && !imageUrl) {
      return NextResponse.json({ error: "Choose an image for banners, photos, and flyers." }, { status: 400 });
    }
    if (imageUrl && !imageUrl.includes("/storage/v1/object/public/organization-media/")) {
      return NextResponse.json({ error: "Upload images using the image picker." }, { status: 400 });
    }
    const { error } = await supabase
      .from("landing_page_content")
      .update({
        content_type: contentType,
        title,
        body: typeof body.message === "string" ? body.message.trim() || null : null,
        image_url: imageUrl,
        action_label: typeof body.actionLabel === "string" ? body.actionLabel.trim() || null : null,
        action_href: typeof body.actionHref === "string" ? body.actionHref.trim() || null : null,
        sort_order: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
      })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "deleteLandingContent") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "Landing content is required." }, { status: 400 });
    const { error } = await supabase.from("landing_page_content").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "createGrandMaster") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const position = typeof body.position === "string" ? body.position.trim() : "";
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
    const activeFrom = typeof body.activeFrom === "string" && body.activeFrom ? body.activeFrom : null;
    const inactiveOn = typeof body.inactiveOn === "string" && body.inactiveOn ? body.inactiveOn : null;
    if (!name || !position || !imageUrl) return NextResponse.json({ error: "Name, position, and an uploaded photo are required." }, { status: 400 });
    if (!imageUrl.includes("/storage/v1/object/public/organization-media/")) return NextResponse.json({ error: "Upload the photo using the image picker." }, { status: 400 });
    if (activeFrom && inactiveOn && inactiveOn < activeFrom) return NextResponse.json({ error: "Inactive date cannot be before active date." }, { status: 400 });
    const { error } = await supabase.from("grand_masters").insert({ name, position, image_url: imageUrl, active_from: activeFrom, inactive_on: inactiveOn, description: typeof body.description === "string" ? body.description.trim() || null : null, sort_order: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0, created_by: admin.adminId });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "updateGrandMaster") {
    const id = typeof body.id === "string" ? body.id : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const position = typeof body.position === "string" ? body.position.trim() : "";
    const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
    const activeFrom = typeof body.activeFrom === "string" && body.activeFrom ? body.activeFrom : null;
    const inactiveOn = typeof body.inactiveOn === "string" && body.inactiveOn ? body.inactiveOn : null;
    if (!id || !name || !position || !imageUrl) return NextResponse.json({ error: "Name, position, and an uploaded photo are required." }, { status: 400 });
    if (!imageUrl.includes("/storage/v1/object/public/organization-media/")) return NextResponse.json({ error: "Upload the photo using the image picker." }, { status: 400 });
    if (activeFrom && inactiveOn && inactiveOn < activeFrom) return NextResponse.json({ error: "Inactive date cannot be before active date." }, { status: 400 });
    const { error } = await supabase.from("grand_masters").update({ name, position, image_url: imageUrl, active_from: activeFrom, inactive_on: inactiveOn, description: typeof body.description === "string" ? body.description.trim() || null : null, sort_order: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0 }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "deleteGrandMaster") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) return NextResponse.json({ error: "A Grand Master is required." }, { status: 400 });
    const { error } = await supabase.from("grand_masters").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setVisibility") {
    const key = typeof body.key === "string" ? body.key : "";
    if (!key || typeof body.visible !== "boolean") return NextResponse.json({ error: "Invalid visibility setting." }, { status: 400 });
    const { error } = await supabase.from("dashboard_visibility_settings").upsert({ key, visible: body.visible });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "setAnnouncementActive" || body.action === "setDonationMethodActive" || body.action === "setLandingContentActive" || body.action === "setGrandMasterActive") {
    const id = typeof body.id === "string" ? body.id : "";
    if (!id || typeof body.isActive !== "boolean") return NextResponse.json({ error: "Invalid update." }, { status: 400 });
    const table = body.action === "setAnnouncementActive" ? "announcements" : body.action === "setDonationMethodActive" ? "donation_methods" : body.action === "setGrandMasterActive" ? "grand_masters" : "landing_page_content";
    const { error } = await supabase.from(table).update({ is_active: body.isActive }).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
