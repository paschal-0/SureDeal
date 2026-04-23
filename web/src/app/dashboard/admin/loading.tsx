export default function AdminRoleRouterLoading() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8FAF3] px-6 py-10 text-[#191C18] dark:bg-[#050813] dark:text-[#EFF2EB]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(circle_at_0%_0%,#C8F542,transparent_45%),radial-gradient(circle_at_100%_100%,#73FCCF,transparent_45%)]" />
        <div className="absolute right-0 top-0 hidden h-full w-[32%] border-l border-[#C4C9AF]/25 lg:block">
          <div className="h-full w-full opacity-20 [background-image:linear-gradient(to_right,#C4C9AF33_1px,transparent_1px),linear-gradient(to_bottom,#C4C9AF33_1px,transparent_1px)] [background-size:56px_56px]" />
        </div>
      </div>

      <div className="absolute left-8 top-8">
        <p className="font-headline text-2xl font-black tracking-tight">Ethereal Vault Admin</p>
      </div>

      <section className="relative z-10 w-full max-w-3xl text-center">
        <div className="mx-auto mb-12 flex h-64 w-64 items-center justify-center">
          <div className="relative flex h-full w-full items-center justify-center rounded-full border border-[#C4C9AF]/35 bg-white/30 shadow-[0_20px_50px_rgba(25,28,24,0.06)] backdrop-blur-xl dark:bg-[#111A42]/60">
            <div className="absolute inset-4 rounded-full border border-dashed border-[#4F6600]/35" />
            <div className="absolute h-[2px] w-full animate-[scan_2.8s_linear_infinite] bg-gradient-to-r from-transparent via-[#C8F542] to-transparent" />
            <div className="relative flex h-40 w-40 items-center justify-center rounded-full bg-white shadow-sm dark:bg-[#0B1227]">
              <span className="material-symbols-outlined text-6xl text-[#4F6600]" style={{ fontVariationSettings: "'FILL' 1" }}>
                verified_user
              </span>
            </div>
            <div className="absolute -right-2 top-6 rounded-full bg-white p-3 shadow-sm dark:bg-[#0B1227]">
              <span className="material-symbols-outlined text-[#006C52]">shield</span>
            </div>
            <div className="absolute -left-2 bottom-8 rounded-full bg-white p-2 shadow-sm dark:bg-[#0B1227]">
              <span className="material-symbols-outlined text-[#006E2D]">lock_open</span>
            </div>
          </div>
        </div>

        <h1 className="font-headline text-5xl font-black tracking-tight md:text-6xl">
          Authorizing duty scope...
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-lg text-[#444935] dark:text-[#9EA8CC]">
          Establishing secure handshake with the Trust Registry
        </p>

        <div className="mx-auto mt-10 flex max-w-xl flex-wrap items-center justify-center gap-4 text-center">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Status
            </p>
            <p className="mt-1 rounded-full bg-[#73FCCF]/35 px-3 py-1 font-mono text-xs font-bold text-[#007459]">
              ACTIVE_SESSION
            </p>
          </div>
          <div className="h-8 w-px bg-[#C4C9AF]/40" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Node
            </p>
            <p className="mt-1 font-mono text-xs">VAULT-ALPHA-09</p>
          </div>
          <div className="h-8 w-px bg-[#C4C9AF]/40" />
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Latency
            </p>
            <p className="mt-1 font-mono text-xs">14ms</p>
          </div>
        </div>

        <div className="mx-auto mt-10 grid max-w-2xl grid-cols-1 gap-3 opacity-45 grayscale sm:grid-cols-3">
          <div className="rounded-2xl bg-white/70 p-5 dark:bg-[#111A42]/60">
            <span className="material-symbols-outlined text-[#4F6600]">verified_user</span>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Trust Control
            </p>
          </div>
          <div className="rounded-2xl bg-white/70 p-5 dark:bg-[#111A42]/60">
            <span className="material-symbols-outlined text-[#4F6600]">assignment_late</span>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Ops Queue
            </p>
          </div>
          <div className="rounded-2xl bg-white/70 p-5 dark:bg-[#111A42]/60">
            <span className="material-symbols-outlined text-[#4F6600]">admin_panel_settings</span>
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Super Admin
            </p>
          </div>
        </div>
      </section>

      <footer className="absolute bottom-8 left-8 right-8 flex items-end justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
            Encryption Standard
          </p>
          <p className="mt-1 font-mono text-xs text-[#444935] dark:text-[#9EA8CC]">
            AES-256-GCM / Quantum-Resistant
          </p>
        </div>
        <div className="flex items-end gap-5">
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Terminal ID
            </p>
            <p className="mt-1 font-mono text-xs text-[#444935] dark:text-[#9EA8CC]">ADM-7742-XP</p>
          </div>
          <div className="rounded-xl bg-[#C8F542] p-2">
            <span className="material-symbols-outlined text-[#566E00]" style={{ fontVariationSettings: "'FILL' 1" }}>
              shield_with_heart
            </span>
          </div>
        </div>
      </footer>

      <style>{`
        @keyframes scan {
          0% { transform: translateY(-130px); opacity: 0; }
          50% { opacity: 1; }
          100% { transform: translateY(130px); opacity: 0; }
        }
      `}</style>
    </main>
  );
}
