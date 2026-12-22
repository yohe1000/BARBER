import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AppRoute, navigateTo } from '../lib/router';

interface NavbarProps {
  route: AppRoute;
}

export function Navbar({ route }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; href: string; active: boolean }> = [
    { label: 'Inicio', href: '/', active: route.view === 'home' },
    { label: 'Panel Barbero', href: '/panel', active: route.view === 'panel' },
    { label: 'Super-Admin', href: '/admin', active: route.view === 'admin' },
  ];

  const handleNav = (href: string) => {
    setMobileOpen(false);
    navigateTo(href);
  };

  return (
    <header className="sticky top-0 z-40 h-14 sm:h-16 bg-[#0B0B0D]/90 backdrop-blur-md border-b border-[#26262E]">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          className="font-display text-2xl font-bold tracking-wider text-[#F4F3EF] hover:text-[#E5B45B] transition-colors whitespace-nowrap shrink-0"
        >
          TURNOBARBER
        </a>

        {/* Zone 2: Clean single-line text links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={`#${item.href}`}
              onClick={(e) => {
                e.preventDefault();
                handleNav(item.href);
              }}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                item.active
                  ? 'text-[#F4F3EF] border-[#D4A044]'
                  : 'border-transparent hover:text-[#F4F3EF] hover:border-[#26262E]'
              }`}
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Zone 3: 1 primary action (desktop) + mobile menu button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav('/registro')}
            className="hidden sm:inline-flex items-center justify-center min-h-[40px] px-4 py-2 text-xs font-semibold tracking-wide bg-[#D4A044] text-[#0B0B0D] rounded-lg hover:bg-[#E5B45B] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Registrar Barbería
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-[#F4F3EF] hover:bg-[#1C1C22] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="md:hidden bg-[#141418] border-b border-[#26262E] px-4 pt-2 pb-5 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.href}
              type="button"
              onClick={() => handleNav(item.href)}
              className={`w-full text-left px-3 min-h-[44px] rounded-lg text-sm font-medium flex items-center transition-colors ${
                item.active
                  ? 'bg-[#1C1C22] text-[#E5B45B]'
                  : 'text-[#F4F3EF] hover:bg-[#1C1C22]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => handleNav('/registro')}
              className="w-full min-h-[48px] bg-[#D4A044] text-[#0B0B0D] font-semibold text-sm rounded-lg hover:bg-[#E5B45B] transition-colors"
            >
              Registrar Barbería
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
