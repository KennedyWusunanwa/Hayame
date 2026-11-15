"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, CheckCircle2, Landmark, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Provider = { code: string; name: string; method: "bank" | "mobile_money"; recommended: boolean; note: string | null };
type Method = {
  method: "bank" | "mobile_money";
  provider_code: string;
  provider_name: string;
  account_number_masked: string;
  account_name: string;
  name_verified: boolean;
  updated_at: string;
};

const fieldClass =
  "h-11 w-full rounded-xl border border-sky-100 bg-white px-3 text-sm text-[#06223a] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

/** Where the host is paid: shows the saved account, or a form to set or change it. */
export function PayoutMethodCard({ initial, available }: { initial: Method | null; available: boolean }) {
  const [saved, setSaved] = useState<Method | null>(initial);
  const [editing, setEditing] = useState(!initial);
  const [providers, setProviders] = useState<{ mobile_money: Provider[]; banks: Provider[] } | null>(null);
  const [kind, setKind] = useState<"mobile_money" | "bank">(initial?.method ?? "mobile_money");
  const [providerCode, setProviderCode] = useState(initial?.provider_code ?? "");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState(initial?.account_name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!editing || providers) return;
    fetch("/api/payouts/providers")
      .then((res) => res.json())
      .then((payload) => setProviders(payload?.data ?? { mobile_money: [], banks: [] }))
      .catch(() => setError("Couldn't load the list of banks. Check your connection and try again."));
  }, [editing, providers]);

  const options = useMemo(() => (kind === "bank" ? providers?.banks : providers?.mobile_money) ?? [], [kind, providers]);
  const chosen = options.find((item) => item.code === providerCode);

  async function save() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/payouts/method", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: kind, provider_code: providerCode, account_number: accountNumber, account_name: accountName }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.message ?? "Couldn't save your payout details.");
      setSaved(payload?.data?.method ?? null);
      setNotice(payload?.message ?? "Saved.");
      setAccountNumber("");
      setEditing(false);
    } catch (problem: any) {
      setError(String(problem?.message ?? "Couldn't save your payout details."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Banknote className="h-5 w-5 text-brand" /> Where you get paid
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!available ? (
          <p className="text-sm text-slate-600">Payout details will be available here shortly.</p>
        ) : saved && !editing ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-brand">
                {saved.method === "bank" ? <Landmark className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
              </span>
              <div>
                <p className="font-semibold text-[#06223a]">{saved.provider_name}</p>
                <p className="text-sm text-slate-600">
                  {saved.account_number_masked} · {saved.account_name}
                </p>
                {saved.name_verified ? (
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Name confirmed with {saved.method === "bank" ? "the bank" : "the network"}
                  </p>
                ) : null}
              </div>
            </div>
            <button type="button" onClick={() => setEditing(true)} className="text-sm font-semibold text-brand hover:underline">
              Change
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Choose where Hayame should send your earnings. You can be paid to mobile money or to a bank account in Ghana.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(["mobile_money", "bank"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setKind(option);
                    setProviderCode("");
                  }}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold transition",
                    kind === option ? "border-brand bg-sky-50 text-brand" : "border-sky-100 text-slate-600 hover:border-sky-200",
                  )}
                >
                  {option === "bank" ? <Landmark className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
                  {option === "bank" ? "Bank account" : "Mobile money"}
                </button>
              ))}
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-[#06223a]">{kind === "bank" ? "Your bank" : "Your network"}</span>
              <select value={providerCode} onChange={(event) => setProviderCode(event.target.value)} className={fieldClass} disabled={!providers}>
                <option value="">{providers ? "Choose one" : "Loading…"}</option>
                {options.some((item) => item.recommended) ? (
                  <optgroup label="Recommended">
                    {options.filter((item) => item.recommended).map((item) => (
                      <option key={item.code} value={item.code}>{item.name}</option>
                    ))}
                  </optgroup>
                ) : null}
                {options.some((item) => !item.recommended) ? (
                  <optgroup label={kind === "bank" ? "All other banks" : "Other networks"}>
                    {options.filter((item) => !item.recommended).map((item) => (
                      <option key={item.code} value={item.code}>{item.name}</option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
              {chosen?.note ? <span className="block text-xs font-medium text-emerald-700">{chosen.note}</span> : null}
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-[#06223a]">{kind === "bank" ? "Account number" : "Mobile money number"}</span>
              <input
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder={kind === "bank" ? "Digits only" : "024 123 4567"}
                className={fieldClass}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-[#06223a]">Name on the account</span>
              <input
                value={accountName}
                onChange={(event) => setAccountName(event.target.value)}
                autoComplete="off"
                placeholder="Exactly as your bank or network has it"
                className={fieldClass}
              />
            </label>

            {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={save}
                disabled={busy || !providerCode || !accountNumber.trim() || !accountName.trim()}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Save payout details
              </button>
              {saved ? (
                <button type="button" onClick={() => { setEditing(false); setError(null); }} className="text-sm font-semibold text-slate-600 hover:underline">
                  Cancel
                </button>
              ) : null}
            </div>
            <p className="flex items-start gap-2 text-xs text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              We email you every time these details change. Hayame staff will never ask for your PIN or password.
            </p>
          </div>
        )}
        {notice ? <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p> : null}
      </CardContent>
    </Card>
  );
}
