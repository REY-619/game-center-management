import Link from 'next/link';

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight">
      <span className="relative flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan to-violet">
        <span className="font-mono text-sm text-black">GZ</span>
      </span>
      <span className="text-lg">
        GAME<span className="text-cyan">ZONE</span>
      </span>
    </Link>
  );
}

export function SiteHeader({ onBook }: { onBook: () => void }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-background/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-7 text-sm text-muted md:flex">
          <a href="#branches" className="hover:text-foreground">Branches</a>
          <a href="#games" className="hover:text-foreground">Games</a>
          <a href="#pricing" className="hover:text-foreground">Pricing</a>
          <a href="#tournaments" className="hover:text-foreground">Tournaments</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/pos" className="hidden h-9 items-center rounded-lg px-3 text-sm text-muted hover:bg-surface-2 hover:text-foreground sm:inline-flex">
            Staff POS
          </Link>
          <button
            onClick={onBook}
            className="inline-flex h-9 items-center rounded-lg bg-cyan px-4 text-sm font-medium text-black shadow-[0_0_24px_-6px] shadow-cyan/60 hover:bg-cyan/90 cursor-pointer"
          >
            Book now
          </button>
        </div>
      </div>
    </header>
  );
}