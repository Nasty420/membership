import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const member = await requireActiveMember(); if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const [categories, opportunities, portfolio, balance, documents, contributions] = await Promise.all([
    supabase.from("investment_categories").select("*").eq("is_active", true).order("sort_order").order("name"),
    supabase.from("investment_opportunities").select("*, investment_categories(name), investment_documents(id, title, storage_path)").eq("is_active", true).eq("project_status", "open").order("created_at", { ascending: false }),
    supabase.from("member_investments").select("*, investment_opportunities(name, cover_image_url, projected_return_text, risk_level, duration_months, starts_on, matures_on)").eq("member_id", member.memberId).order("invested_at", { ascending: false }),
    supabase.from("member_balances").select("current_balance, pending_withdrawals").eq("member_id", member.memberId).maybeSingle(),
    supabase.from("investment_documents").select("id, opportunity_id, title, storage_path"),
    supabase.from("member_investments").select("opportunity_id, amount, status").not("status", "in", "(cancelled,rejected)"),
  ]);
  const error = [categories.error, opportunities.error, portfolio.error, balance.error, documents.error, contributions.error].find(Boolean); if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const raisedByOpportunity = (contributions.data ?? []).reduce<Record<string, number>>((totals, investment: any) => { totals[investment.opportunity_id] = (totals[investment.opportunity_id] ?? 0) + Number(investment.amount); return totals; }, {});
  return NextResponse.json({ categories: categories.data ?? [], opportunities: (opportunities.data ?? []).map((opportunity: any) => ({ ...opportunity, raised_amount: raisedByOpportunity[opportunity.id] ?? 0 })), portfolio: portfolio.data ?? [], availableBalance: Number(balance.data?.current_balance ?? 0) - Number(balance.data?.pending_withdrawals ?? 0) });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember(); if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const body = await req.json().catch(() => null); const amount = Number(body?.amount);
  if (typeof body?.opportunityId !== "string" || typeof body?.submissionKey !== "string" || body?.acceptedRisk !== true || !Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter a valid amount and confirm the investment risk disclosure." }, { status: 400 });
  const { data, error } = await supabaseAdmin().rpc("create_member_investment", { p_member_id: member.memberId, p_opportunity_id: body.opportunityId, p_amount: amount, p_submission_key: body.submissionKey });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 }); return NextResponse.json({ ok: true, investmentId: data });
}
