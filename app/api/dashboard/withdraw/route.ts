import { NextRequest, NextResponse } from "next/server";
import { requireActiveMember } from "@/lib/memberAccess";
import { supabaseAdmin } from "@/lib/supabase/server";

export async function GET() {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const supabase = supabaseAdmin();
  const { data: profile } = await supabase.from("members").select("country_code").eq("id", member.memberId).single();
  const [{ data: banks }, { data: accounts }, { data: cryptoMethods }, { data: eligibility, error: eligibilityError }] = await Promise.all([
    profile?.country_code ? supabase.from("banks").select("id, name, payout_instructions").eq("country_code", profile.country_code).eq("is_active", true).order("name") : Promise.resolve({ data: [] }),
    supabase.from("member_payout_accounts").select("id, account_holder_name, account_reference, banks(name, country_code)").eq("member_id", member.memberId),
    supabase.from("payment_methods").select("crypto_network").eq("method_type", "crypto").eq("is_active", true).not("crypto_network", "is", null),
    supabase.rpc("get_member_withdrawal_item_eligibility", { p_member_id: member.memberId }),
  ]);
  if (eligibilityError) return NextResponse.json({ error: eligibilityError.message }, { status: 500 });
  return NextResponse.json({ countryCode: profile?.country_code ?? null, banks: banks ?? [], accounts: accounts ?? [], cryptoNetworks: [...new Set((cryptoMethods ?? []).map((method: any) => method.crypto_network).filter(Boolean))], eligibility: eligibility ?? { eligible: false, requiredItems: [], missingItems: [] } });
}

export async function POST(req: NextRequest) {
  const member = await requireActiveMember();
  if (!member) return NextResponse.json({ error: "Account not accessible." }, { status: 403 });
  const body = await req.json().catch(() => null); const supabase = supabaseAdmin();
  if (body?.action === "addPayoutAccount") {
    if (typeof body.bankId !== "string" || typeof body.accountHolderName !== "string" || typeof body.accountReference !== "string" || !body.accountHolderName.trim() || !body.accountReference.trim()) return NextResponse.json({ error: "Select a bank and enter account details." }, { status: 400 });
    const { data: profile } = await supabase.from("members").select("country_code").eq("id", member.memberId).single();
    const { data: bank } = await supabase.from("banks").select("id").eq("id", body.bankId).eq("country_code", profile?.country_code ?? "").eq("is_active", true).maybeSingle();
    if (!bank) return NextResponse.json({ error: "Select a bank available in your country." }, { status: 400 });
    const { error } = await supabase.from("member_payout_accounts").insert({ member_id: member.memberId, bank_id: bank.id, account_holder_name: body.accountHolderName.trim(), account_reference: body.accountReference.trim() });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 }); return NextResponse.json({ ok: true });
  }
  const amount = Number(body?.amount);
  const method = body?.method;
  const payoutAccountId = method === "bank" && typeof body?.payoutAccountId === "string" ? body.payoutAccountId : null;
  const cryptoNetwork = typeof body?.cryptoNetwork === "string" ? body.cryptoNetwork.trim() : "";
  const cryptoAddress = typeof body?.cryptoAddress === "string" ? body.cryptoAddress.trim() : "";
  if (!amount || amount <= 0 || !["bank", "crypto"].includes(method)) return NextResponse.json({ error: "Enter an amount and choose bank or crypto withdrawal." }, { status: 400 });
  if (method === "bank" && !payoutAccountId) return NextResponse.json({ error: "Select a bank payout account." }, { status: 400 });
  if (method === "crypto" && (!cryptoNetwork || !cryptoAddress || cryptoAddress.length > 300)) return NextResponse.json({ error: "Select a crypto network and enter a valid wallet address." }, { status: 400 });
  if (method === "crypto") {
    const { data: configured } = await supabase.from("payment_methods").select("id").eq("method_type", "crypto").eq("is_active", true).eq("crypto_network", cryptoNetwork).limit(1);
    if (!configured?.length) return NextResponse.json({ error: "Choose an active crypto network." }, { status: 400 });
  }
  const { data: eligibility, error: eligibilityError } = await supabase.rpc("get_member_withdrawal_item_eligibility", { p_member_id: member.memberId });
  if (eligibilityError) return NextResponse.json({ error: eligibilityError.message }, { status: 500 });
  if (!eligibility?.eligible) return NextResponse.json({ error: "Withdrawal Unavailable: Your withdrawal is currently restricted because your required membership items have not yet been fully acquired. Please complete the required items listed in your membership Items table before requesting a withdrawal." }, { status: 403 });
  const destinationDetails = method === "crypto" ? `Network: ${cryptoNetwork}\nWallet address: ${cryptoAddress}` : null;
  const { data: request, error } = await supabase.rpc("create_member_withdrawal_request_v2", { p_member_id: member.memberId, p_amount: amount, p_method: method, p_payout_account_id: payoutAccountId, p_destination_details: destinationDetails });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, requestId: request });
}
