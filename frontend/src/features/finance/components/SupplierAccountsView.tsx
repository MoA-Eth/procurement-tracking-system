"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDollarSign,
  FileDown,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { AuthUser } from "@/lib/authTypes";
import {
  closeSupplierAccount,
  fetchSupplierAccount,
  fetchSupplierAccounts,
  formatEtb,
  requestSupplierAccountClosure,
  type SupplierAccount,
  type SupplierAccountMovement,
  type SupplierAccountSummary,
} from "../api/financeApi";

interface SupplierAccountsViewProps {
  currentUser: AuthUser;
}

type AccountTab = "statement" | "obligations";

function formatMoney(value: number, currency: string) {
  return `${currency} ${formatEtb(value)}`;
}

function movementLabel(movement: SupplierAccountMovement) {
  return movement.type === "OBLIGATION" ? "Contract obligation" : "Payment";
}

export function SupplierAccountsView({ currentUser }: SupplierAccountsViewProps) {
  void currentUser;
  const [accounts, setAccounts] = useState<SupplierAccountSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [account, setAccount] = useState<SupplierAccount | null>(null);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<AccountTab>("statement");
  const [closureReason, setClosureReason] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [accountLoading, setAccountLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setListLoading(true);
      setError(null);
      fetchSupplierAccounts(search)
        .then(({ data }) => {
          if (!active) return;
          setAccounts(data);
          setSelectedId((current) =>
            data.some((item) => item.supplier.id === current)
              ? current
              : (data[0]?.supplier.id ?? ""),
          );
        })
        .catch((cause: unknown) => {
          if (active) {
            setError(cause instanceof Error ? cause.message : "Unable to load supplier accounts.");
          }
        })
        .finally(() => {
          if (active) setListLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search]);

  useEffect(() => {
    if (!selectedId) {
      setAccount(null);
      return;
    }
    let active = true;
    setAccountLoading(true);
    fetchSupplierAccount(selectedId)
      .then(({ data }) => {
        if (active) setAccount(data);
      })
      .catch((cause: unknown) => {
        if (active) {
          setAccount(null);
          setError(cause instanceof Error ? cause.message : "Unable to load this supplier account.");
        }
      })
      .finally(() => {
        if (active) setAccountLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedId]);

  async function refreshAccount() {
    if (!selectedId) return;
    const [accountResponse, listResponse] = await Promise.all([
      fetchSupplierAccount(selectedId),
      fetchSupplierAccounts(search),
    ]);
    setAccount(accountResponse.data);
    setAccounts(listResponse.data);
  }

  async function handleRequestClosure(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId) return;
    setActionLoading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestSupplierAccountClosure(selectedId, closureReason.trim());
      setNotice(result.message);
      setClosureReason("");
      await refreshAccount();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to submit the closure request.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCloseAccount() {
    if (!selectedId || !window.confirm("Close this supplier account?")) return;
    setActionLoading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await closeSupplierAccount(selectedId);
      setNotice(result.message);
      await refreshAccount();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to close this supplier account.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleExport() {
    if (!account) return;
    const XLSX = await import("xlsx");
    const rows = account.movements.map((movement) => ({
      Date: new Date(movement.date).toLocaleDateString(),
      Type: movementLabel(movement),
      Reference: movement.reference,
      Description: movement.description,
      Currency: movement.currency,
      Debit: movement.debit,
      Credit: movement.credit,
      Balance: movement.balance,
    }));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Account Statement");
    XLSX.writeFile(workbook, `${account.supplier.name.replace(/[^a-z0-9]+/gi, "_")}_statement.xlsx`);
  }

  async function handleGenerateStatement() {
    if (!selectedId) return;
    setAccountLoading(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetchSupplierAccount(selectedId);
      setAccount(response.data);
      setActiveTab("statement");
      setNotice("Account statement generated.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "Unable to generate this account statement.");
    } finally {
      setAccountLoading(false);
    }
  }

  return (
    <main className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Finance · Supplier services</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950">Supplier accounts</h1>
          <p className="mt-1 text-sm text-slate-600">Balances, obligations, statements and closure requests</p>
        </div>
        <button
          type="button"
          onClick={() => void refreshAccount().catch(() => setError("Unable to refresh this account."))}
          disabled={listLoading || accountLoading}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw size={15} className={listLoading || accountLoading ? "animate-spin" : ""} />
          Refresh
        </button>
      </header>

      {(error || notice) && (
        <div
          role={error ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${
            error
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {error ? <AlertTriangle size={17} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
          <span>{error || notice}</span>
        </div>
      )}

      <div className="grid min-h-[620px] gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col border-y border-slate-200 lg:border lg:rounded-md">
          <div className="border-b border-slate-200 p-3">
            <label htmlFor="supplier-account-search" className="sr-only">Search supplier accounts</label>
            <div className="flex h-10 items-center gap-2 rounded-md border border-slate-300 bg-white px-3">
              <Search size={16} className="shrink-0 text-slate-400" />
              <input
                id="supplier-account-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name or TIN"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
              />
            </div>
            <p className="mt-2 text-xs text-slate-500">{accounts.length} supplier accounts</p>
          </div>
          <div className="min-h-40 flex-1 overflow-y-auto">
            {listLoading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-sm text-slate-500">
                <Loader2 size={16} className="animate-spin" /> Loading accounts
              </div>
            ) : accounts.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">No supplier accounts found.</p>
            ) : (
              accounts.map((item) => (
                <button
                  key={item.supplier.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.supplier.id);
                    setNotice(null);
                    setError(null);
                  }}
                  aria-current={selectedId === item.supplier.id ? "true" : undefined}
                  className={`block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50 ${
                    selectedId === item.supplier.id ? "bg-emerald-50/70" : "bg-white"
                  }`}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">{item.supplier.name}</span>
                      <span className="mt-1 block font-mono text-xs text-slate-500">TIN {item.supplier.tinNumber}</span>
                    </span>
                    <span className={`mt-0.5 shrink-0 text-[10px] font-semibold uppercase ${item.supplier.status === "CLOSED" ? "text-slate-500" : "text-emerald-700"}`}>
                      {item.supplier.status}
                    </span>
                  </span>
                  <span className="mt-2 block text-xs text-slate-600">
                    {item.balances.length
                      ? item.balances.map((balance) => formatMoney(balance.outstandingBalance, balance.currency)).join(" · ")
                      : "No outstanding balance"}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="min-w-0">
          {accountLoading ? (
            <div className="flex min-h-72 items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin" /> Loading account
            </div>
          ) : !account ? (
            <div className="flex min-h-72 flex-col items-center justify-center text-center text-slate-500">
              <CircleDollarSign size={28} className="mb-3 text-slate-300" />
              <p className="text-sm">Select a supplier account to review its balance and statement.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <section className="border-y border-slate-200 py-4 sm:border sm:rounded-md sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-950">{account.supplier.name}</h2>
                      <span className={`rounded-sm px-2 py-0.5 text-xs font-semibold ${account.supplier.status === "CLOSED" ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-800"}`}>
                        {account.supplier.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-500">TIN {account.supplier.tinNumber}</p>
                    <p className="mt-1 text-sm text-slate-600">{account.supplier.email || "No email"} · {account.supplier.phone || "No phone"}</p>
                  </div>
                  <div className="grid min-w-[220px] gap-2 sm:grid-cols-2">
                    {account.balances.length ? account.balances.map((balance) => (
                      <div key={balance.currency} className="border-l-2 border-emerald-600 pl-3">
                        <p className="text-[11px] font-semibold uppercase text-slate-500">{balance.currency} balance</p>
                        <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-950">{formatEtb(balance.outstandingBalance)}</p>
                      </div>
                    )) : (
                      <div className="border-l-2 border-emerald-600 pl-3">
                        <p className="text-[11px] font-semibold uppercase text-slate-500">Outstanding balance</p>
                        <p className="mt-0.5 text-base font-semibold text-slate-950">None</p>
                      </div>
                    )}
                    <div className="border-l-2 border-slate-300 pl-3">
                      <p className="text-[11px] font-semibold uppercase text-slate-500">Open obligations</p>
                      <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-950">{account.obligations.length}</p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="border-y border-slate-200 py-4 sm:border sm:rounded-md sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Account closure</h3>
                    <p className="mt-1 text-xs text-slate-500">Closure is finalized only after all supplier obligations are settled.</p>
                  </div>
                  {account.closureRequest?.status === "REQUESTED" && (
                    <button
                      type="button"
                      onClick={() => void handleCloseAccount()}
                      disabled={!account.canClose || actionLoading}
                      className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      {actionLoading ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                      Close account
                    </button>
                  )}
                </div>
                {account.supplier.status === "CLOSED" ? (
                  <p className="mt-3 flex items-center gap-2 text-sm text-slate-600"><CheckCircle2 size={16} className="text-emerald-700" /> Account closed</p>
                ) : account.closureRequest?.status === "REQUESTED" ? (
                  <div className="mt-3 rounded-sm border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                    <p className="font-semibold">Closure request pending</p>
                    <p className="mt-1">{account.closureRequest.reason}</p>
                    {!account.canClose && (
                      <p className="mt-2 text-xs">Resolve the listed obligations before the account can be closed.</p>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleRequestClosure} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                    <label className="min-w-0 flex-1 text-xs font-medium text-slate-700">
                      Closure reason
                      <textarea
                        value={closureReason}
                        onChange={(event) => setClosureReason(event.target.value)}
                        required
                        minLength={5}
                        maxLength={2000}
                        rows={2}
                        className="mt-1 block w-full resize-y rounded-md border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-emerald-700 focus:ring-1 focus:ring-emerald-700"
                        placeholder="Provide the reason for requesting account closure"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={actionLoading || closureReason.trim().length < 5}
                      className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {actionLoading ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
                      Submit request
                    </button>
                  </form>
                )}
              </section>

              <section className="supplier-account-print space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-950">Account statement</h3>
                    <p className="mt-1 text-xs text-slate-500">Contract obligations and recorded payments</p>
                  </div>
                  <div className="supplier-account-print-actions flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateStatement()}
                      title="Generate account statement"
                      aria-label="Generate account statement"
                      className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800"
                    >
                      <FileText size={15} /> Generate statement
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      title="Print account statement"
                      aria-label="Print account statement"
                      className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Printer size={15} /> Print
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport()}
                      title="Export account statement"
                      aria-label="Export account statement"
                      className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <FileDown size={15} /> Export
                    </button>
                  </div>
                </div>

                <div className="supplier-account-print-actions inline-flex rounded-md border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="Account detail view">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "statement"}
                    onClick={() => setActiveTab("statement")}
                    className={`rounded-sm px-3 py-1.5 text-xs font-semibold ${activeTab === "statement" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
                  >Statement movements</button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "obligations"}
                    onClick={() => setActiveTab("obligations")}
                    className={`rounded-sm px-3 py-1.5 text-xs font-semibold ${activeTab === "obligations" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
                  >Obligations</button>
                </div>

                {activeTab === "statement" ? (
                  <div className="overflow-x-auto border-y border-slate-200 sm:border sm:rounded-md">
                    <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Date</th>
                          <th className="px-3 py-2.5 font-semibold">Movement</th>
                          <th className="px-3 py-2.5 font-semibold">Reference</th>
                          <th className="px-3 py-2.5 font-semibold">Currency</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Debit</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Credit</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {account.movements.map((movement, index) => (
                          <tr key={`${movement.reference}-${movement.type}-${index}`} className="text-slate-700">
                            <td className="whitespace-nowrap px-3 py-2.5">{new Date(movement.date).toLocaleDateString()}</td>
                            <td className="px-3 py-2.5">
                              <span className="font-medium text-slate-900">{movementLabel(movement)}</span>
                              <span className="mt-0.5 block text-[11px] text-slate-500">{movement.description}</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 font-mono">{movement.reference}</td>
                            <td className="px-3 py-2.5">{movement.currency}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{movement.debit ? formatEtb(movement.debit) : "—"}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{movement.credit ? formatEtb(movement.credit) : "—"}</td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatEtb(movement.balance)}</td>
                          </tr>
                        ))}
                        {account.movements.length === 0 && (
                          <tr><td colSpan={7} className="px-3 py-10 text-center text-slate-500">No account movements recorded.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto border-y border-slate-200 sm:border sm:rounded-md">
                    <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5 font-semibold">Contract</th>
                          <th className="px-3 py-2.5 font-semibold">Status</th>
                          <th className="px-3 py-2.5 font-semibold">Currency</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Obligation</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Paid</th>
                          <th className="px-3 py-2.5 text-right font-semibold">Outstanding</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {account.obligations.map((obligation) => (
                          <tr key={obligation.contractId} className="text-slate-700">
                            <td className="px-3 py-2.5">
                              <span className="font-mono font-medium text-slate-900">{obligation.contractNo}</span>
                              {obligation.purchaseOrderNo && <span className="mt-0.5 block text-[11px] text-slate-500">PO {obligation.purchaseOrderNo}</span>}
                            </td>
                            <td className="px-3 py-2.5">{obligation.status}</td>
                            <td className="px-3 py-2.5">{obligation.currency}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{formatEtb(obligation.totalAmount)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{formatEtb(obligation.paidAmount)}</td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatEtb(obligation.outstandingAmount)}</td>
                          </tr>
                        ))}
                        {account.obligations.length === 0 && (
                          <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-500">No outstanding obligations.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </section>
      </div>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .supplier-account-print, .supplier-account-print * { visibility: visible !important; }
          .supplier-account-print { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; padding: 0 !important; }
          .supplier-account-print-actions { display: none !important; }
        }
      `}</style>
    </main>
  );
}