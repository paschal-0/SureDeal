"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
    Shield,
    ArrowLeft,
    Loader2,
    Package,
    Briefcase,
    Car,
    Home,
    Monitor,
    HelpCircle,
} from "lucide-react";

const categories = [
    { value: "PRODUCT", label: "Product", icon: <Package className="w-5 h-5" />, desc: "Physical goods (phones, laptops, etc.)" },
    { value: "SERVICE", label: "Service", icon: <Briefcase className="w-5 h-5" />, desc: "Freelance work, design, development" },
    { value: "VEHICLE", label: "Vehicle", icon: <Car className="w-5 h-5" />, desc: "Cars, motorcycles, and vehicles" },
    { value: "PROPERTY", label: "Property", icon: <Home className="w-5 h-5" />, desc: "Real estate deposits and rentals" },
    { value: "DIGITAL_GOODS", label: "Digital Goods", icon: <Monitor className="w-5 h-5" />, desc: "Software, domains, crypto, etc." },
    { value: "OTHER", label: "Other", icon: <HelpCircle className="w-5 h-5" />, desc: "Any other type of transaction" },
];

export default function NewEscrowPage() {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [step, setStep] = useState(1);
    const [form, setForm] = useState({
        title: "",
        description: "",
        amount: "",
        category: "PRODUCT",
        sellerEmail: "",
        inspectionPeriod: 3,
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError("");

        try {
            const res = await fetch("/api/escrows", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...form,
                    amount: parseFloat(form.amount),
                }),
            });

            const data = await res.json();

            if (!res.ok) {
                setError(data.error || "Failed to create escrow");
                setLoading(false);
                return;
            }

            router.push(`/dashboard/escrows/${data.escrow.id}`);
        } catch {
            setError("Something went wrong. Please try again.");
            setLoading(false);
        }
    };

    const formatAmount = (value: string) => {
        const num = parseFloat(value);
        if (isNaN(num)) return "₦0.00";
        return new Intl.NumberFormat("en-NG", {
            style: "currency",
            currency: "NGN",
        }).format(num);
    };

    const calculateFeeDisplay = (value: string) => {
        const num = parseFloat(value);
        if (isNaN(num) || num <= 0) return "₦0.00";
        let fee: number;
        if (num <= 50000) fee = Math.max(num * 0.025, 250);
        else if (num <= 500000) fee = num * 0.02;
        else fee = num * 0.015;
        return new Intl.NumberFormat("en-NG", {
            style: "currency",
            currency: "NGN",
        }).format(fee);
    };

    return (
        <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
            {/* Header */}
            <div className="max-w-2xl mx-auto mb-8">
                <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" /> Back to Dashboard
                </Link>

                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
                        <Shield className="w-5 h-5 text-white" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold">Create New Escrow</h1>
                        <p className="text-sd-text-muted text-sm">
                            Step {step} of 2 — {step === 1 ? "Deal Details" : "Review & Create"}
                        </p>
                    </div>
                </div>
            </div>

            <div className="max-w-2xl mx-auto">
                {error && (
                    <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm mb-6">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit}>
                    {step === 1 && (
                        <div className="space-y-6 animate-fade-in">
                            {/* Category Selection */}
                            <div>
                                <label className="block text-sm font-medium mb-3">Category</label>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                    {categories.map((cat) => (
                                        <button
                                            key={cat.value}
                                            type="button"
                                            onClick={() => setForm({ ...form, category: cat.value })}
                                            className={`glass-card p-4 text-left transition-all ${form.category === cat.value
                                                    ? "border-sd-primary-light bg-sd-primary/10"
                                                    : "hover:border-sd-border/80"
                                                }`}
                                        >
                                            <div className={`mb-2 ${form.category === cat.value ? "text-sd-primary-light" : "text-sd-text-muted"}`}>
                                                {cat.icon}
                                            </div>
                                            <p className="text-sm font-medium">{cat.label}</p>
                                            <p className="text-xs text-sd-text-muted mt-1">{cat.desc}</p>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Title */}
                            <div>
                                <label className="block text-sm font-medium mb-2">Deal Title</label>
                                <input
                                    type="text"
                                    className="input-field"
                                    placeholder="e.g. iPhone 15 Pro Max purchase"
                                    value={form.title}
                                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                                    required
                                    maxLength={100}
                                />
                            </div>

                            {/* Description */}
                            <div>
                                <label className="block text-sm font-medium mb-2">
                                    Description <span className="text-sd-text-muted/50">(optional)</span>
                                </label>
                                <textarea
                                    className="input-field min-h-[100px] resize-y"
                                    placeholder="Describe the item, service, or deal details..."
                                    value={form.description}
                                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                                    maxLength={2000}
                                />
                            </div>

                            {/* Amount */}
                            <div>
                                <label className="block text-sm font-medium mb-2">Amount (₦)</label>
                                <input
                                    type="number"
                                    className="input-field text-lg"
                                    placeholder="100000"
                                    value={form.amount}
                                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                                    required
                                    min={500}
                                    step="0.01"
                                />
                                {form.amount && (
                                    <div className="mt-2 flex items-center justify-between text-sm">
                                        <span className="text-sd-text-muted">
                                            Amount: {formatAmount(form.amount)}
                                        </span>
                                        <span className="text-sd-text-muted">
                                            Fee: {calculateFeeDisplay(form.amount)}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Seller Email */}
                            <div>
                                <label className="block text-sm font-medium mb-2">Seller Email</label>
                                <input
                                    type="email"
                                    className="input-field"
                                    placeholder="seller@example.com"
                                    value={form.sellerEmail}
                                    onChange={(e) => setForm({ ...form, sellerEmail: e.target.value })}
                                    required
                                />
                                <p className="text-xs text-sd-text-muted mt-1.5">
                                    The seller must have a SureDeal account
                                </p>
                            </div>

                            {/* Inspection Period */}
                            <div>
                                <label className="block text-sm font-medium mb-2">
                                    Inspection Period (days)
                                </label>
                                <select
                                    className="input-field"
                                    value={form.inspectionPeriod}
                                    onChange={(e) =>
                                        setForm({ ...form, inspectionPeriod: parseInt(e.target.value) })
                                    }
                                >
                                    {[1, 2, 3, 5, 7, 14].map((d) => (
                                        <option key={d} value={d}>
                                            {d} day{d > 1 ? "s" : ""}
                                        </option>
                                    ))}
                                </select>
                                <p className="text-xs text-sd-text-muted mt-1.5">
                                    Days you have to inspect after delivery before funds auto-release
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setStep(2)}
                                className="btn-primary w-full justify-center !py-3.5"
                                disabled={!form.title || !form.amount || !form.sellerEmail}
                            >
                                Continue to Review
                            </button>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-6 animate-fade-in">
                            <div className="glass-card p-6 space-y-4">
                                <h2 className="text-lg font-semibold mb-2">Review Your Escrow</h2>

                                {[
                                    { label: "Category", value: categories.find((c) => c.value === form.category)?.label },
                                    { label: "Title", value: form.title },
                                    { label: "Amount", value: formatAmount(form.amount) },
                                    { label: "Platform Fee", value: calculateFeeDisplay(form.amount) },
                                    { label: "Seller", value: form.sellerEmail },
                                    { label: "Inspection", value: `${form.inspectionPeriod} day${form.inspectionPeriod > 1 ? "s" : ""}` },
                                ].map((item, i) => (
                                    <div key={i} className="flex items-center justify-between py-2 border-b border-sd-border/50 last:border-0">
                                        <span className="text-sd-text-muted text-sm">{item.label}</span>
                                        <span className="font-medium text-sm">{item.value}</span>
                                    </div>
                                ))}

                                {form.description && (
                                    <div className="pt-2">
                                        <p className="text-sd-text-muted text-sm mb-1">Description</p>
                                        <p className="text-sm">{form.description}</p>
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setStep(1)}
                                    className="btn-secondary flex-1 justify-center"
                                >
                                    Back
                                </button>
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="btn-primary flex-1 justify-center !py-3.5"
                                >
                                    {loading ? (
                                        <Loader2 className="w-5 h-5 animate-spin" />
                                    ) : (
                                        "Create Escrow"
                                    )}
                                </button>
                            </div>
                        </div>
                    )}
                </form>
            </div>
        </div>
    );
}
