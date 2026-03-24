import Link from "next/link";
import {
  Shield,
  Lock,
  ArrowRight,
  CheckCircle2,
  Zap,
  Users,
  Eye,
  Clock,
  ShieldCheck,
  Banknote,
  MessageSquare,
  Star,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-sd-bg-dark text-sd-text">
      {/* Navigation */}
      <nav className="fixed top-0 w-full z-50 border-b border-sd-border/50 bg-sd-bg-dark/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold tracking-tight">SureDeal</span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm text-sd-text-muted">
            <a href="#how-it-works" className="hover:text-sd-text transition-colors">How it works</a>
            <a href="#features" className="hover:text-sd-text transition-colors">Features</a>
            <a href="#pricing" className="hover:text-sd-text transition-colors">Pricing</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="btn-secondary text-sm !py-2.5 !px-5">
              Log in
            </Link>
            <Link href="/auth/register" className="btn-primary text-sm !py-2.5 !px-5">
              Get Started <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-20">
        {/* Background effects */}
        <div className="absolute inset-0 bg-grid opacity-30" />
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-sd-primary/10 rounded-full blur-3xl animate-pulse-slow" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl animate-pulse-slow" style={{ animationDelay: "2s" }} />

        <div className="relative max-w-5xl mx-auto px-6 text-center">
          <div className="animate-slide-up">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-sd-primary/10 border border-sd-primary/20 text-sd-primary-light text-sm font-medium mb-8">
              <Lock className="w-4 h-4" />
              Trusted by 10,000+ transactions
            </div>

            <h1 className="text-5xl md:text-7xl font-extrabold leading-tight tracking-tight mb-6">
              Buy & Sell Online
              <br />
              <span className="gradient-text">Without the Risk</span>
            </h1>

            <p className="text-lg md:text-xl text-sd-text-muted max-w-2xl mx-auto mb-10 leading-relaxed">
              SureDeal holds funds securely until both buyer and seller fulfill their
              obligations. No more scams. No more lost money. Just safe, transparent deals.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12">
              <Link href="/auth/register" className="btn-primary text-base !py-4 !px-8">
                Start a Free Escrow <ArrowRight className="w-5 h-5" />
              </Link>
              <a href="#how-it-works" className="btn-secondary text-base !py-4 !px-8">
                See How It Works
              </a>
            </div>

            {/* Trust indicators */}
            <div className="flex flex-wrap items-center justify-center gap-6 text-sd-text-muted text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sd-success" />
                Bank-Level Security
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sd-success" />
                KYC Verified Users
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sd-success" />
                Dispute Resolution
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-sd-success" />
                Instant Payouts
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section id="how-it-works" className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              How SureDeal <span className="gradient-text">Works</span>
            </h2>
            <p className="text-sd-text-muted text-lg max-w-xl mx-auto">
              Three simple steps to a safe transaction
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                step: "01",
                icon: <Banknote className="w-6 h-6" />,
                title: "Create & Fund",
                desc: "Buyer creates an escrow deal and pays. Funds are held securely in a trust account — not by the seller.",
              },
              {
                step: "02",
                icon: <Eye className="w-6 h-6" />,
                title: "Deliver & Inspect",
                desc: "Seller delivers the goods or service. Buyer has an inspection period to verify everything is as agreed.",
              },
              {
                step: "03",
                icon: <ShieldCheck className="w-6 h-6" />,
                title: "Release or Dispute",
                desc: "Buyer confirms delivery and funds release to the seller. If there's an issue, open a dispute and we'll mediate.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="glass-card p-8 relative group hover:border-sd-primary/30 transition-all duration-300"
              >
                <div className="text-5xl font-black text-sd-border/40 absolute top-6 right-8 group-hover:text-sd-primary/20 transition-colors">
                  {item.step}
                </div>
                <div className="w-12 h-12 rounded-xl bg-sd-primary/10 border border-sd-primary/20 flex items-center justify-center text-sd-primary-light mb-6">
                  {item.icon}
                </div>
                <h3 className="text-xl font-bold mb-3">{item.title}</h3>
                <p className="text-sd-text-muted leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-24 px-6 bg-sd-bg-card/30">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Built for <span className="gradient-text">Trust</span>
            </h2>
            <p className="text-sd-text-muted text-lg max-w-xl mx-auto">
              Everything you need to transact safely online
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                icon: <Lock className="w-5 h-5" />,
                title: "Secure Fund Holding",
                desc: "Funds are held in segregated trust accounts, not our operating balance.",
              },
              {
                icon: <Zap className="w-5 h-5" />,
                title: "Instant Notifications",
                desc: "Real-time updates via email and SMS at every step of the transaction.",
              },
              {
                icon: <Users className="w-5 h-5" />,
                title: "KYC Verification",
                desc: "All users are identity-verified via BVN for transactions over ₦100,000.",
              },
              {
                icon: <MessageSquare className="w-5 h-5" />,
                title: "Dispute Resolution",
                desc: "Fair, transparent dispute process with evidence submission and expert mediation.",
              },
              {
                icon: <Clock className="w-5 h-5" />,
                title: "Auto-Release Timer",
                desc: "Configurable inspection periods with automatic release if buyer doesn't respond.",
              },
              {
                icon: <Shield className="w-5 h-5" />,
                title: "Fraud Protection",
                desc: "Advanced risk scoring and transaction monitoring to prevent scams.",
              },
            ].map((feature, i) => (
              <div
                key={i}
                className="glass-card p-6 hover:border-sd-primary/20 transition-all duration-300 group"
              >
                <div className="w-10 h-10 rounded-lg bg-sd-primary/10 border border-sd-primary/20 flex items-center justify-center text-sd-primary-light mb-4 group-hover:bg-sd-primary/20 transition-colors">
                  {feature.icon}
                </div>
                <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                <p className="text-sd-text-muted text-sm leading-relaxed">
                  {feature.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Perfect for <span className="gradient-text">Every Deal</span>
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { emoji: "📱", title: "Electronics", desc: "Buy phones, laptops & gadgets safely" },
              { emoji: "🎨", title: "Freelance Work", desc: "Hire designers, developers & writers" },
              { emoji: "🚗", title: "Vehicles", desc: "Secure deposits for car purchases" },
              { emoji: "🏠", title: "Property", desc: "Hold deposits during inspections" },
            ].map((item, i) => (
              <div
                key={i}
                className="glass-card p-6 text-center hover:border-sd-primary/20 hover:translate-y-[-4px] transition-all duration-300"
              >
                <div className="text-4xl mb-4">{item.emoji}</div>
                <h3 className="font-semibold mb-2">{item.title}</h3>
                <p className="text-sd-text-muted text-sm">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-24 px-6 bg-sd-bg-card/30">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Transparent <span className="gradient-text">Pricing</span>
            </h2>
            <p className="text-sd-text-muted text-lg">
              Simple fees. No hidden charges. Buyer pays full amount, fee is deducted from seller payout.
            </p>
          </div>

          <div className="glass-card glow overflow-hidden">
            <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-sd-border">
              {[
                { range: "₦0 – ₦50,000", fee: "2.5%", min: "Min ₦250" },
                { range: "₦50K – ₦500K", fee: "2.0%", min: null },
                { range: "₦500K+", fee: "1.5%", min: null },
              ].map((tier, i) => (
                <div key={i} className="p-8 text-center">
                  <p className="text-sd-text-muted text-sm mb-2">{tier.range}</p>
                  <p className="text-4xl font-bold gradient-text mb-2">{tier.fee}</p>
                  {tier.min && (
                    <p className="text-sd-text-muted text-xs">{tier.min}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials */}
      <section className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Trusted by <span className="gradient-text">Real People</span>
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                name: "Adebayo O.",
                role: "Phone Seller",
                text: "I sell phones on Instagram and buyers used to ghost me. With SureDeal, I know the money is secured before I ship. Game changer!",
              },
              {
                name: "Chioma N.",
                role: "Freelance Designer",
                text: "No more chasing clients for payment. I deliver my work, the client confirms, and I get paid. Simple and stress-free.",
              },
              {
                name: "Emeka K.",
                role: "Car Buyer",
                text: "Bought a used car from someone in another state. SureDeal held the deposit while I inspected the car. Felt completely safe.",
              },
            ].map((testimonial, i) => (
              <div key={i} className="glass-card p-6">
                <div className="flex gap-1 mb-4">
                  {[...Array(5)].map((_, j) => (
                    <Star key={j} className="w-4 h-4 fill-sd-accent text-sd-accent" />
                  ))}
                </div>
                <p className="text-sd-text-muted text-sm leading-relaxed mb-4">
                  &ldquo;{testimonial.text}&rdquo;
                </p>
                <div>
                  <p className="font-semibold text-sm">{testimonial.name}</p>
                  <p className="text-sd-text-muted text-xs">{testimonial.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 px-6">
        <div className="max-w-3xl mx-auto text-center">
          <div className="glass-card glow p-12 md:p-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">
              Ready to deal with <span className="gradient-text">confidence?</span>
            </h2>
            <p className="text-sd-text-muted text-lg mb-8">
              Create your first escrow in under 2 minutes. No setup fees, no monthly charges.
            </p>
            <Link href="/auth/register" className="btn-primary text-base !py-4 !px-10">
              Create Free Account <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-sd-border py-12 px-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sd-primary to-sd-primary-light flex items-center justify-center">
              <Shield className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold">SureDeal</span>
          </div>
          <div className="flex items-center gap-6 text-sm text-sd-text-muted">
            <a href="#" className="hover:text-sd-text transition-colors">Privacy Policy</a>
            <a href="#" className="hover:text-sd-text transition-colors">Terms of Service</a>
            <a href="#" className="hover:text-sd-text transition-colors">Contact</a>
          </div>
          <p className="text-sd-text-muted text-sm">
            &copy; {new Date().getFullYear()} SureDeal. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
