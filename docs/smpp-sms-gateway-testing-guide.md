# Production SMS Gateway Testing Guide (SMPP v3.4)

This guide covers configuring and verifying the **Ethio Telecom SMPP v3.4 SMS gateway** directly from the **Procurement Tracking System** UI (`/workspace/finance-settings`).

---

## 1. Prerequisites

- **Latest Code Deployed:** Both backend and frontend must be running `main` commit `88de581` or newer.
- **Network Reachability:** The **production backend server** must be able to reach the Ethio Telecom SMSC over TCP (`10.204.181.70:5019`) via MoA LAN, SMS VPN, or firewall allowlist.
- **Account Role:** Sign in as a **`FINANCE`** user (administrators do not see the finance pages).

Quick TCP check from the backend host:

```powershell
Test-NetConnection 10.204.181.70 -Port 5019
```

*(or on Linux: `nc -vz 10.204.181.70 5019`)*

---

## 2. Configure SMPP Settings in the UI

1. Open **Finance Disbursements → Settings** (`/workspace/finance-settings`).
2. Switch to the **Gateway & Rules** tab.
3. Configure the parameters:
   - **SMS Alerts Enabled:** Checked (`ON`)
   - **Mock Mode:** **Unchecked (`OFF`)** *(required for live dispatch; Mock Mode only logs locally)*
   - **Alert Threshold (ETB):** Set your minimum amount (default `20,000,000`)
   - **Gateway Protocol:** Select **`SMPP v3.4 TCP (Ethio Telecom SMSC)`**
   - **SMSC Host / IP:** `10.204.181.70`
   - **SMSC Port:** `5019`
   - **Username / System ID:** `6031`
   - **SMPP Password:** `<SMPP_PASSWORD>` *(stored masked as `***` on reload)*
   - **Source Address / Shortcode (Optional):** `6031` *(leave blank to default to System ID)*
4. Click **`Save Gateway Settings`** and confirm **`Settings saved.`** appears.

---

## 3. Send a Connectivity Test SMS

1. Open the **Connectivity Test** tab.
2. Confirm the diagnostic summary shows:
   - **Protocol:** `SMPP v3.4 (TCP)` · **Mode:** `Live`
   - **Endpoint:** `10.204.181.70:5019` · **System ID:** `6031`
3. Enter a test phone number (`+2519...` or `09...`) and click **`Send Test SMS`**.
4. **Expected result:**
   - Screen displays a green confirmation: `SMPP ESME_ROK (Message ID: ...)`
   - Phone receives: `[MoA Test] SMS gateway connectivity check from Procurement System.`

---

## 4. End-to-End Disbursement Alert Test (Optional)

1. Go to the **Subscribers** tab, add at least one executive phone number (`+2519...` or `09...`), and click **`Save Changes`**.
2. Open **Finance Disbursements** (`/workspace/finance-disbursements`).
3. Click **`New Disbursement`** and record a payment `>=` the configured **Alert Threshold**.
4. Click the recorded row to verify **SMS Status** (`Sent`) and the **SMS Delivery Log** (`SmsLog`). If an earlier attempt failed, use **Retry SMS** in the detail drawer.

---

## 5. Troubleshooting

| Symptom / Response | Cause | Resolution |
| :--- | :--- | :--- |
| `Mock mode: SMS logged to console` | Mock Mode is still enabled | Uncheck **Mock Mode** under **Gateway & Rules** and click **Save Gateway Settings**. |
| `SMPP connection timed out` / `ECONNREFUSED` / `ENETUNREACH` | Backend cannot reach `10.204.181.70:5019` | Verify VPN tunnel, routing, and outbound TCP `5019` firewall rules on the backend server. |
| `ESME_RINVPASWD` / `ESME_RINVSYSID` / `ESME_RBINDFAIL` | Invalid System ID or bind password | Re-enter `6031` and the SMPP password, then save again. |
| `ESME_RINVSRCADR` | SMSC rejected sender address | Confirm with Ethio Telecom whether **Source Address** should be `6031` or left blank. |
| `ESME_RINVDSTADR` | Invalid destination phone format | Use `+2519...` or `09...` (normalized automatically to `2519...`). |
