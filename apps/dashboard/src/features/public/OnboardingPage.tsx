import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Info } from 'lucide-react';
import { apiRequest } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { useToast } from '../../components/ToastProvider.js';

const STEPS = [
  'Business Information',
  'Business Category',
  'Contact Details',
  'Settlement Preferences',
  'Sandbox Configuration',
  'Review & Confirmation',
];

export function OnboardingPage() {
  const { activeMerchant, refreshUser } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    businessName: activeMerchant?.name ?? 'Deccan Commerce Pvt Ltd',
    legalName: activeMerchant?.legalName ?? 'Deccan Commerce Private Limited',
    gstSyntheticRef: 'SYNTH-29AABCU9603R1ZM',
    category: activeMerchant?.businessCategory ?? 'E-Commerce & Retail',
    subCategory: 'Digital & Physical Goods',
    contactName: 'Operations Lead',
    contactEmail: 'ops@deccancommerce.in',
    contactPhone: '+91-98000-00000',
    settlementCycle: 'T+1',
    settlementCurrency: 'INR',
    bankAccountMasked: 'HDFC **** 4821 (Synthetic)',
    defaultProvider: 'mock_psp',
    captureMode: 'automatic',
  });

  async function handleFinish() {
    setSaving(true);
    try {
      await apiRequest('/merchants/current/onboarding', {
        method: 'POST',
        body: form,
      });
      await refreshUser();
      pushToast({ title: 'Sandbox onboarding saved', description: 'Merchant workspace is active in Test Mode.', tone: 'success' });
      navigate('/app');
    } catch (err) {
      pushToast({ title: 'Could not save onboarding', description: err instanceof Error ? err.message : 'Error', tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F7FA] px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-2 rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[12px] text-[#1E40AF]">
          <Info className="h-4 w-4 shrink-0" />
          <span>
            <strong>Simulated Sandbox Onboarding:</strong> Use synthetic business values only. Never enter real Aadhaar,
            PAN, card credentials, or banking passwords. This demo flow does not perform regulatory KYC.
          </span>
        </div>

        <div className="rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
            <div>
              <h1 className="text-[20px] font-semibold text-[#172B4D]">Merchant Sandbox Onboarding</h1>
              <p className="text-[12px] text-[#64748B]">
                Step {step + 1} of {STEPS.length}: {STEPS[step]}
              </p>
            </div>
            <span className="rounded-[6px] bg-[#FFF7ED] px-2.5 py-1 text-[12px] font-medium text-[#D97706]">
              Sandbox Only
            </span>
          </div>

          <div className="mt-4 grid grid-cols-6 gap-1.5">
            {STEPS.map((label, idx) => (
              <div key={label} className="space-y-1">
                <div className={`h-1.5 rounded-full ${idx <= step ? 'bg-[#2563EB]' : 'bg-[#E2E8F0]'}`} />
                <p className="hidden truncate text-[10px] text-[#64748B] sm:block">{label}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 space-y-4">
            {step === 0 && (
              <>
                <div>
                  <label className="block text-[12px] font-medium">Display Business Name</label>
                  <input
                    value={form.businessName}
                    onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Synthetic Legal Entity Name</label>
                  <input
                    value={form.legalName}
                    onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Synthetic Tax Reference</label>
                  <input
                    value={form.gstSyntheticRef}
                    onChange={(e) => setForm({ ...form, gstSyntheticRef: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
                  />
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <div>
                  <label className="block text-[12px] font-medium">Business Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  >
                    <option>E-Commerce & Retail</option>
                    <option>SaaS & Subscriptions</option>
                    <option>Logistics & Mobility</option>
                    <option>Education & EdTech</option>
                    <option>B2B Marketplace</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Sub-category</label>
                  <input
                    value={form.subCategory}
                    onChange={(e) => setForm({ ...form, subCategory: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <label className="block text-[12px] font-medium">Primary Contact Name</label>
                  <input
                    value={form.contactName}
                    onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Operations Email</label>
                  <input
                    value={form.contactEmail}
                    onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Synthetic Phone</label>
                  <input
                    value={form.contactPhone}
                    onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <label className="block text-[12px] font-medium">Settlement Cycle</label>
                  <select
                    value={form.settlementCycle}
                    onChange={(e) => setForm({ ...form, settlementCycle: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  >
                    <option value="T+1">T+1 Business Day</option>
                    <option value="T+2">T+2 Business Days</option>
                    <option value="Instant">Instant Sandbox Settlement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Default Settlement Currency</label>
                  <select
                    value={form.settlementCurrency}
                    onChange={(e) => setForm({ ...form, settlementCurrency: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  >
                    <option value="INR">INR (Indian Rupee)</option>
                    <option value="USD">USD (US Dollar)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Synthetic Bank Label (No Real Account Numbers)</label>
                  <input
                    value={form.bankAccountMasked}
                    onChange={(e) => setForm({ ...form, bankAccountMasked: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  />
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <div>
                  <label className="block text-[12px] font-medium">Default Sandbox Connector</label>
                  <select
                    value={form.defaultProvider}
                    onChange={(e) => setForm({ ...form, defaultProvider: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  >
                    <option value="mock_psp">Mock PSP (Configurable Faults)</option>
                    <option value="razorpay_test">Razorpay Test Mode Adapter</option>
                    <option value="stripe_sandbox">Stripe Sandbox Adapter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium">Capture Policy</label>
                  <select
                    value={form.captureMode}
                    onChange={(e) => setForm({ ...form, captureMode: e.target.value })}
                    className="mt-1 h-9 w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                  >
                    <option value="automatic">Automatic Capture</option>
                    <option value="manual">Manual Authorization & Capture</option>
                  </select>
                </div>
              </>
            )}

            {step === 5 && (
              <div className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-[13px] space-y-2">
                <div className="flex items-center gap-2 font-semibold text-[#16865C]">
                  <CheckCircle2 className="h-4 w-4" />
                  Ready to activate Sandbox Workspace
                </div>
                <p><strong>Business:</strong> {form.businessName} ({form.category})</p>
                <p><strong>Contact:</strong> {form.contactName} · {form.contactEmail}</p>
                <p><strong>Settlement:</strong> {form.settlementCycle} in {form.settlementCurrency} ({form.bankAccountMasked})</p>
                <p><strong>Connector:</strong> {form.defaultProvider} ({form.captureMode})</p>
              </div>
            )}
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#E2E8F0] pt-4">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => s - 1)}
              className="rounded-[6px] border border-[#CBD5E1] px-4 py-2 text-[13px] font-medium text-[#172B4D] disabled:opacity-40"
            >
              Back
            </button>
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="rounded-[6px] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                Continue
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish()}
                className="rounded-[6px] bg-[#16865C] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#15734E] disabled:opacity-50"
              >
                {saving ? 'Activating...' : 'Complete Sandbox Setup'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
