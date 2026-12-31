"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Loader2,
  MonitorCog,
  Save,
  ShieldCheck,
  Users,
  SlidersHorizontal,
  Search,
} from "lucide-react";
import type { AuthUser } from "@/lib/authTypes";
import { fetchUsers, fetchAuditLogs, type ApiUser, type AuditLogEntry } from "@/lib/adminApi";
import { directApiFetch } from "@/lib/apiClient";

interface CbsAdministrationViewProps {
  currentUser: AuthUser;
}

type AdminTab = "users" | "groups" | "branches" | "calendar" | "limits" | "devices";

type ConfigRecord = Record<string, string | boolean>;

const TABS: { id: AdminTab; label: string; icon: typeof Users }[] = [
  { id: "users", label: "CBS users", icon: Users },
  { id: "groups", label: "User groups & permissions", icon: ShieldCheck },
  { id: "branches", label: "Branches", icon: Building2 },
  { id: "calendar", label: "Business calendar & holidays", icon: CalendarDays },
  { id: "limits", label: "Transaction limits", icon: SlidersHorizontal },
  { id: "devices", label: "Device access & audit trails", icon: MonitorCog },
];

const SECTION_KEYS: Record<Exclude<AdminTab, "users" | "devices">, string> = {
  groups: "groups",
  branches: "branches",
  calendar: "calendar",
  limits: "limits",
};

const FIELD_LABELS: Record<Exclude<AdminTab, "users" | "devices">, string[]> = {
  groups: ["Group name", "Permissions"],
  branches: ["Branch code", "Branch name"],
  calendar: ["Date", "Holiday name"],
  limits: ["Transaction type", "Daily limit (ETB)"],
};

function configSectionId(tab: AdminTab) {
  return tab === "devices" ? "devices" : SECTION_KEYS[tab as Exclude<AdminTab, "users" | "devices">];
}

export function CbsAdministrationView({ currentUser }: CbsAdministrationViewProps) {
  void currentUser;
  const [activeTab, setActiveTab] = useState<AdminTab>("users");
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [records, setRecords] = useState<ConfigRecord[]>([]);
  const [draft, setDraft] = useState<ConfigRecord>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab === "users") {
      setLoading(true);
      fetchUsers({ page: 1, pageSize: 50, search: search || undefined })
        .then((response) => setUsers(response.data))
        .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load CBS users."))
        .finally(() => setLoading(false));
    }

    if (activeTab === "devices") {
      setLoading(true);
      Promise.all([
        directApiFetch<{ data: ConfigRecord[] }>("/admin/cbs-administration/devices"),
        fetchAuditLogs({ page: 1, pageSize: 30 }),
      ])
        .then(([deviceResponse, auditResponse]) => {
          setRecords(deviceResponse.data);
          setAuditLogs(auditResponse.data);
        })
        .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load device controls."))
        .finally(() => setLoading(false));
    }

    if (activeTab !== "users" && activeTab !== "devices") {
      setLoading(true);
      directApiFetch<{ data: ConfigRecord[] }>(`/admin/cbs-administration/${configSectionId(activeTab)}`)
        .then((response) => setRecords(response.data))
        .catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to load settings."))
        .finally(() => setLoading(false));
    }
  }, [activeTab, search]);

  async function saveRecords(nextRecords: ConfigRecord[]) {
    if (activeTab === "users") return;
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await directApiFetch(`/admin/cbs-administration/${configSectionId(activeTab)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: nextRecords }),
      });
      setRecords(nextRecords);
      setDraft({});
      setNotice("Changes saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  }

  function addRecord() {
    if (Object.values(draft).some((value) => String(value).trim() === "")) {
      setError("Complete all fields before adding a record.");
      return;
    }
    void saveRecords([...records, { ...draft, active: true }]);
  }

  const configLabels = activeTab === "users" || activeTab === "devices"
    ? null
    : FIELD_LABELS[activeTab];

  return (
    <main className="space-y-5 p-4 sm:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Administrator</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">CBS Administration</h1>
        <p className="mt-1 text-sm text-slate-600">Central banking service access and operational controls</p>
      </header>

      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <CheckCircle2 size={16} /> {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => { setActiveTab(tab.id); setNotice(null); setError(null); }}
              className={`inline-flex h-9 items-center gap-2 rounded-md px-3 text-xs font-semibold ${
                activeTab === tab.id ? "bg-emerald-700 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 size={18} className="animate-spin" /> Loading
        </div>
      ) : activeTab === "users" ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2">
            <Search size={15} className="text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search CBS users" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          </div>
          <div className="overflow-x-auto border-y border-slate-200 sm:border sm:rounded-md">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2.5">User</th><th className="px-3 py-2.5">Role</th><th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Created</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => (
                  <tr key={user.id} className="text-slate-700"><td className="px-3 py-2.5"><span className="font-medium text-slate-950">{user.displayName}</span><span className="block text-xs text-slate-500">{user.email}</span></td><td className="px-3 py-2.5">{user.role}</td><td className="px-3 py-2.5">{user.isActive ? "Active" : "Inactive"}</td><td className="px-3 py-2.5">{new Date(user.createdAt).toLocaleDateString()}</td></tr>
                ))}
                {users.length === 0 && <tr><td colSpan={4} className="px-3 py-10 text-center text-slate-500">No CBS users found.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      ) : activeTab === "devices" ? (
        <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <section className="space-y-3 border-y border-slate-200 py-4 sm:border sm:rounded-md sm:p-4">
            <h2 className="text-sm font-semibold text-slate-950">Allowed devices</h2>
            <div className="grid gap-2">
              <input value={String(draft.deviceName || "")} onChange={(event) => setDraft((value) => ({ ...value, deviceName: event.target.value }))} placeholder="Device name / identifier" className="h-9 rounded-md border border-slate-300 px-3 text-sm" />
              <input value={String(draft.owner || "")} onChange={(event) => setDraft((value) => ({ ...value, owner: event.target.value }))} placeholder="Assigned user or branch" className="h-9 rounded-md border border-slate-300 px-3 text-sm" />
              <button type="button" onClick={addRecord} disabled={saving} className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> Add device</button>
            </div>
            <div className="divide-y divide-slate-100">{records.map((record, index) => <div key={index} className="py-2 text-sm"><p className="font-medium text-slate-900">{record.deviceName}</p><p className="text-xs text-slate-500">{record.owner}</p></div>)}</div>
          </section>
          <section className="border-y border-slate-200 py-4 sm:border sm:rounded-md sm:p-4">
            <h2 className="text-sm font-semibold text-slate-950">Device access audit trail</h2>
            <div className="mt-3 divide-y divide-slate-100">{auditLogs.map((log) => <div key={log.id} className="py-2.5 text-xs"><p className="font-medium text-slate-900">{log.action}</p><p className="mt-0.5 text-slate-500">{log.user?.displayName || log.user?.name || log.user?.email || "System"} · {new Date(log.createdAt).toLocaleString()}</p></div>)}</div>
          </section>
        </div>
      ) : configLabels ? (
        <section className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="space-y-3 border-y border-slate-200 py-4 sm:border sm:rounded-md sm:p-4">
            <h2 className="text-sm font-semibold text-slate-950">Add {TABS.find((tab) => tab.id === activeTab)?.label}</h2>
            <input value={String(draft.first || "")} onChange={(event) => setDraft((value) => ({ ...value, first: event.target.value }))} placeholder={configLabels[0]} className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm" />
            <input value={String(draft.second || "")} onChange={(event) => setDraft((value) => ({ ...value, second: event.target.value }))} placeholder={configLabels[1]} className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm" />
            <button type="button" onClick={addRecord} disabled={saving} className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> Save record</button>
          </div>
          <div className="border-y border-slate-200 sm:border sm:rounded-md">
            <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2.5">{configLabels[0]}</th><th className="px-3 py-2.5">{configLabels[1]}</th><th className="px-3 py-2.5">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{records.map((record, index) => <tr key={index}><td className="px-3 py-2.5 font-medium text-slate-900">{record.first}</td><td className="px-3 py-2.5 text-slate-700">{record.second}</td><td className="px-3 py-2.5 text-emerald-700">Active</td></tr>)}</tbody></table>
            {records.length === 0 && <p className="px-3 py-10 text-center text-sm text-slate-500">No records configured.</p>}
          </div>
        </section>
      ) : null}
    </main>
  );
}
