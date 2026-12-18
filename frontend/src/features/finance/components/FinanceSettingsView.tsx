"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Users,
  ShieldCheck,
  Plus,
  Trash2,
  Send,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Phone,
  Eye,
  EyeOff,
  Sliders,
  Copy,
  Check,
  Server,
} from "lucide-react";
import type { AuthUser } from "@/lib/authTypes";
import {
  fetchSmsSettings,
  updateSmsSettings,
  sendTestSms,
  formatEtb,
  normalizeEthiopianPhone,
  type SmsSettings,
  type SmsGatewayAuthFormat,
  type SmsGatewayType,
} from "../api/financeApi";

interface FinanceSettingsViewProps {
  currentUser?: AuthUser;
}

type SettingsTab = "subscribers" | "gateway" | "test";

const PRESET_THRESHOLDS = [
  { label: "10M", value: 10000000 },
  { label: "20M", value: 20000000 },
  { label: "50M", value: 50000000 },
  { label: "100M", value: 100000000 },
];

export function FinanceSettingsView({ currentUser }: FinanceSettingsViewProps) {
  void currentUser;
  const [activeTab, setActiveTab] = useState<SettingsTab>("subscribers");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSmppPassword, setShowSmppPassword] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);

  const [testPhone, setTestPhone] = useState("");
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<SmsSettings>({
    smsEnabled: true,
    gatewayType: "HTTP",
    gatewayUrl: "",
    gatewayApiKey: "",
    gatewayAuthFormat: "BEARER",
    smppHost: "",
    smppPort: 5019,
    smppSystemId: "",
    smppPassword: "",
    smppSourceAddr: "",
    thresholdEtb: 20000000,
    recipients: [],
    mockMode: true,
  });

  const [originalSettingsJson, setOriginalSettingsJson] = useState("");
  const [newRecipientName, setNewRecipientName] = useState("");
  const [newRecipientPhone, setNewRecipientPhone] = useState("");
  const [subscriberFilter, setSubscriberFilter] = useState("");
  const [subscriberError, setSubscriberError] = useState<string | null>(null);

  async function loadSettings() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSmsSettings();
      const normalized: SmsSettings = {
        ...res.data,
        gatewayType: res.data.gatewayType ?? "HTTP",
        gatewayAuthFormat: res.data.gatewayAuthFormat ?? "BEARER",
        smppHost: res.data.smppHost ?? "",
        smppPort: res.data.smppPort ?? 5019,
        smppSystemId: res.data.smppSystemId ?? "",
        smppPassword: res.data.smppPassword ?? "",
        smppSourceAddr: res.data.smppSourceAddr ?? "",
      };
      setSettings(normalized);
      setOriginalSettingsJson(JSON.stringify(normalized));
      setShowApiKey(false);
      setShowSmppPassword(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load SMS settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  const hasUnsavedChanges = useMemo(() => {
    if (!originalSettingsJson) return false;
    return JSON.stringify(settings) !== originalSettingsJson;
  }, [settings, originalSettingsJson]);

  const filteredRecipients = useMemo(() => {
    const q = subscriberFilter.trim().toLowerCase();
    if (!q) return settings.recipients;
    return settings.recipients.filter(
      (r) =>
        r.name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q),
    );
  }, [settings.recipients, subscriberFilter]);

  function handleAddRecipient() {
    setSubscriberError(null);
    const name = newRecipientName.trim();
    const phone = normalizeEthiopianPhone(newRecipientPhone);

    if (!name) {
      setSubscriberError("Recipient name is required.");
      return;
    }
    if (!phone || phone.length < 10) {
      setSubscriberError("Enter a valid phone number (e.g. +251911234567).");
      return;
    }
    if (settings.recipients.some((r) => r.phone.replace(/\s+/g, "") === phone)) {
      setSubscriberError("This phone number is already added.");
      return;
    }

    setSettings((prev) => ({
      ...prev,
      recipients: [...prev.recipients, { name, phone }],
    }));
    setNewRecipientName("");
    setNewRecipientPhone("");
  }

  function handleRemoveRecipient(index: number) {
    setSettings((prev) => ({
      ...prev,
      recipients: prev.recipients.filter((_, i) => i !== index),
    }));
  }

  async function handleSaveSettings(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSaving(true);
    setError(null);
    setSaveSuccess(false);

    try {
      const gatewayType: SmsGatewayType = settings.gatewayType ?? "HTTP";
      const trimmedUrl = settings.gatewayUrl.trim();
      const authFormat: SmsGatewayAuthFormat = settings.gatewayAuthFormat ?? "BEARER";
      const submittedKey = settings.gatewayApiKey;
      const trimmedSmppHost = (settings.smppHost ?? "").trim();
      const rawPort = Number(settings.smppPort);
      const smppPort =
        Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
          ? rawPort
          : 5019;
      const trimmedSystemId = (settings.smppSystemId ?? "").trim();
      const submittedSmppPassword = settings.smppPassword ?? "";
      const trimmedSourceAddr = (settings.smppSourceAddr ?? "").trim();

      await updateSmsSettings({
        smsEnabled: settings.smsEnabled,
        gatewayType,
        gatewayUrl: trimmedUrl,
        gatewayApiKey: submittedKey,
        gatewayAuthFormat: authFormat,
        smppHost: trimmedSmppHost,
        smppPort,
        smppSystemId: trimmedSystemId,
        smppPassword: submittedSmppPassword,
        smppSourceAddr: trimmedSourceAddr,
        thresholdEtb: Number(settings.thresholdEtb),
        recipients: settings.recipients,
        mockMode: settings.mockMode,
      });

      const nextSettings: SmsSettings = {
        ...settings,
        gatewayType,
        gatewayUrl: trimmedUrl,
        gatewayAuthFormat: authFormat,
        gatewayApiKey: submittedKey.trim() ? "***" : "",
        smppHost: trimmedSmppHost,
        smppPort,
        smppSystemId: trimmedSystemId,
        smppPassword: submittedSmppPassword ? "***" : "",
        smppSourceAddr: trimmedSourceAddr,
      };
      setSettings(nextSettings);
      setOriginalSettingsJson(JSON.stringify(nextSettings));
      setShowApiKey(false);
      setShowSmppPassword(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    const normalizedPhone = normalizeEthiopianPhone(testPhone);
    if (!normalizedPhone) return;
    setTestPhone(normalizedPhone);
    setTesting(true);
    setTestResult(null);
    try {
      const res = await sendTestSms(normalizedPhone);
      setTestResult(res);
    } catch (err: unknown) {
      setTestResult({
        success: false,
        message: err instanceof Error ? err.message : "Connectivity test failed.",
      });
    } finally {
      setTesting(false);
    }
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
    setCopiedPhone(text);
    setTimeout(() => setCopiedPhone(null), 2000);
  }

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto animate-spin text-emerald-600" size={28} />
          <p className="mt-2.5 text-sm text-slate-500">Loading settings…</p>
        </div>
      </div>
    );
  }

  const isSmpp = (settings.gatewayType ?? "HTTP") === "SMPP";
  const gatewayLocked = settings.canManageGateway === false;

  return (
    <div className="space-y-5">
      {/* Header + Tabs */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Sliders size={20} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                SMS Gateway Settings
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    settings.smsEnabled ? "text-emerald-700" : "text-slate-600"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      settings.smsEnabled ? "bg-emerald-600" : "bg-slate-400"
                    }`}
                  />
                  {settings.smsEnabled ? "Enabled" : "Disabled"}
                </span>
                <span>·</span>
                <span>
                  {settings.mockMode
                    ? "Mock Mode"
                    : isSmpp
                      ? "SMPP v3.4"
                      : "HTTP / REST"}
                </span>
                <span>·</span>
                <span>Threshold: ETB {formatEtb(settings.thresholdEtb)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSettings}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
            {hasUnsavedChanges && (
              <button
                type="button"
                onClick={() => handleSaveSettings()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" size={14} /> Saving…
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} /> Save Changes
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {saveSuccess && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            <span>Settings saved.</span>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
            <AlertTriangle size={15} className="shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab("subscribers")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === "subscribers"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Users size={15} />
            Subscribers
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                activeTab === "subscribers"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {settings.recipients.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("gateway")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === "gateway"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Server size={15} />
            Gateway &amp; Rules
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("test")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === "test"
                ? "border-emerald-600 text-emerald-700"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Send size={15} />
            Connectivity Test
          </button>
        </div>
      </div>

      {/* TAB 1: SUBSCRIBERS */}
      {activeTab === "subscribers" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Add Recipient</h2>
            {subscriberError && (
              <p className="mt-2 text-xs text-red-600">{subscriberError}</p>
            )}
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <input
                  type="text"
                  placeholder="Name or title (e.g. State Minister)"
                  value={newRecipientName}
                  onChange={(e) => setNewRecipientName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddRecipient();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="sm:col-span-4 relative">
                <Phone
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  size={14}
                />
                <input
                  type="tel"
                  placeholder="+251911234567"
                  value={newRecipientPhone}
                  onChange={(e) => setNewRecipientPhone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddRecipient();
                    }
                  }}
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddRecipient}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 px-3 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <Plus size={15} /> Add
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Recipients ({settings.recipients.length})
              </h3>
              {settings.recipients.length > 3 && (
                <input
                  type="text"
                  value={subscriberFilter}
                  onChange={(e) => setSubscriberFilter(e.target.value)}
                  placeholder="Filter recipients…"
                  className="w-52 rounded-lg border border-slate-200 px-3 py-1.5 text-xs placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>

            {settings.recipients.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                No SMS recipients configured.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredRecipients.map((recipient, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between py-2.5 px-2 hover:bg-slate-50 rounded-lg"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">
                        {recipient.name}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                        <span>{recipient.phone}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(recipient.phone)}
                          className="text-slate-400 hover:text-slate-600"
                          title="Copy phone"
                        >
                          {copiedPhone === recipient.phone ? (
                            <Check size={12} className="text-emerald-600" />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTestPhone(recipient.phone);
                          setActiveTab("test");
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveRecipient(idx)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Remove"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GATEWAY & RULES */}
      {activeTab === "gateway" && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-5"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 bg-slate-50/50 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900">SMS Alerts Enabled</p>
                <p className="text-xs text-slate-500">
                  Notify subscribers automatically on high-value disbursements.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.smsEnabled}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, smsEnabled: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 bg-slate-50/50 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900">Mock Mode</p>
                <p className="text-xs text-slate-500">
                  Simulate SMS in logs without calling the live gateway.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.mockMode}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, mockMode: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-sm font-medium text-slate-700">
                Alert Threshold (ETB)
              </label>
              <div className="flex items-center gap-1.5">
                {PRESET_THRESHOLDS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, thresholdEtb: p.value }))}
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      settings.thresholdEtb === p.value
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min="1000"
              step="500000"
              value={settings.thresholdEtb}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  thresholdEtb: parseInt(e.target.value, 10) || 0,
                }))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <fieldset disabled={gatewayLocked} className="min-w-0 space-y-5 disabled:opacity-70">
          {gatewayLocked && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <ShieldCheck size={15} className="shrink-0 text-slate-500" />
              <span>
                Gateway connection and credentials are managed by an administrator. You can still
                change alerts, mock mode, the threshold and subscribers.
              </span>
            </div>
          )}
          <div className="max-w-sm">
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Gateway Protocol
            </label>
            <select
              value={settings.gatewayType ?? "HTTP"}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  gatewayType: e.target.value as SmsGatewayType,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              <option value="HTTP">HTTP / REST Gateway</option>
              <option value="SMPP">SMPP v3.4 TCP (Ethio Telecom SMSC)</option>
            </select>
          </div>

          {isSmpp ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  SMSC Host / IP
                </label>
                <input
                  type="text"
                  value={settings.smppHost ?? ""}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, smppHost: e.target.value }))
                  }
                  placeholder="10.204.181.70"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  SMSC Port
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={settings.smppPort ?? 5019}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      smppPort: e.target.value ? parseInt(e.target.value, 10) : undefined,
                    }))
                  }
                  placeholder="5019"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Username / System ID
                </label>
                <input
                  type="text"
                  value={settings.smppSystemId ?? ""}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, smppSystemId: e.target.value }))
                  }
                  placeholder="6031"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  SMPP Password
                </label>
                <div className="relative">
                  <input
                    type={showSmppPassword && settings.smppPassword !== "***" ? "text" : "password"}
                    value={settings.smppPassword ?? ""}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, smppPassword: e.target.value }))
                    }
                    placeholder="Enter bind password"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-3 pr-9 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  {settings.smppPassword !== "***" && (
                    <button
                      type="button"
                      onClick={() => setShowSmppPassword(!showSmppPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      title={showSmppPassword ? "Hide" : "Show"}
                    >
                      {showSmppPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  )}
                </div>
                {settings.smppPassword === "***" && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Saved on server. Leave as-is to keep, or replace/clear. Re-enter it if you
                    change the host, port or System ID.
                  </p>
                )}
              </div>

              <div className="sm:col-span-2 max-w-sm">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Source Address / Shortcode (Optional)
                </label>
                <input
                  type="text"
                  value={settings.smppSourceAddr ?? ""}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, smppSourceAddr: e.target.value }))
                  }
                  placeholder="Defaults to System ID (e.g. 6031)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Gateway URL
                </label>
                <input
                  type="text"
                  value={settings.gatewayUrl}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, gatewayUrl: e.target.value }))
                  }
                  placeholder="http://172.16.166.186:8080/"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Gateway API Key
                </label>
                <div className="relative">
                  <input
                    type={showApiKey && settings.gatewayApiKey !== "***" ? "text" : "password"}
                    value={settings.gatewayApiKey}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, gatewayApiKey: e.target.value }))
                    }
                    placeholder="Leave blank if IP-whitelisted"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-3 pr-9 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  {settings.gatewayApiKey !== "***" && (
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      title={showApiKey ? "Hide" : "Show"}
                    >
                      {showApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  )}
                </div>
                {settings.gatewayApiKey === "***" && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Saved on server. Leave as-is to keep, or replace/clear. Re-enter it if you
                    change the gateway URL.
                  </p>
                )}
              </div>

              <div className="max-w-sm">
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Authorization Header
                </label>
                <select
                  value={settings.gatewayAuthFormat ?? "BEARER"}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      gatewayAuthFormat: e.target.value as SmsGatewayAuthFormat,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="BEARER">Bearer Token (Authorization: Bearer &lt;key&gt;)</option>
                  <option value="RAW">Raw Token (Authorization: &lt;key&gt;)</option>
                </select>
              </div>
            </div>
          )}
          </fieldset>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="animate-spin" size={15} /> Saving…
                </>
              ) : (
                <>
                  <ShieldCheck size={15} /> {gatewayLocked ? "Save Alert Settings" : "Save Gateway Settings"}
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: CONNECTIVITY TEST */}
      {activeTab === "test" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 space-y-1">
            <div>
              <strong>Protocol:</strong> {isSmpp ? "SMPP v3.4 (TCP)" : "HTTP / REST"} ·{" "}
              <strong>Mode:</strong> {settings.mockMode ? "Mock" : "Live"}
            </div>
            {isSmpp ? (
              <div>
                <strong>Endpoint:</strong>{" "}
                <span className="font-mono">
                  {settings.smppHost
                    ? `${settings.smppHost}:${settings.smppPort ?? 5019}`
                    : "Not configured"}
                </span>{" "}
                · <strong>System ID:</strong>{" "}
                <span className="font-mono">{settings.smppSystemId || "—"}</span>
                {settings.smppSourceAddr ? ` (Sender: ${settings.smppSourceAddr})` : ""}
              </div>
            ) : (
              <div>
                <strong>URL:</strong>{" "}
                <span className="font-mono">{settings.gatewayUrl || "Not configured"}</span> ·{" "}
                <strong>Auth:</strong>{" "}
                {(settings.gatewayAuthFormat ?? "BEARER") === "RAW" ? "Raw" : "Bearer"}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Phone
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={14}
              />
              <input
                type="tel"
                placeholder="+251911234567"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm font-mono text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            {settings.recipients.length > 0 && (
              <select
                onChange={(e) => {
                  if (e.target.value) setTestPhone(e.target.value);
                }}
                value=""
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Pick recipient…</option>
                {settings.recipients.map((r, i) => (
                  <option key={i} value={r.phone}>
                    {r.name} ({r.phone})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleSendTest}
              disabled={testing || !testPhone.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {testing ? (
                <>
                  <Loader2 className="animate-spin" size={14} /> Sending…
                </>
              ) : (
                <>
                  <Send size={14} /> Send Test SMS
                </>
              )}
            </button>
          </div>

          {testResult && (
            <div
              className={`rounded-lg border p-3 text-xs font-mono ${
                testResult.success
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-red-300 bg-red-50 text-red-900"
              }`}
            >
              {testResult.message}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
