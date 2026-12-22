/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Navbar } from './components/Navbar';
import { useHashRoute } from './lib/router';
import { HomePage } from './pages/HomePage';
import { RegisterPage } from './pages/RegisterPage';
import { AdminPage } from './pages/AdminPage';
import { BookingPage } from './pages/BookingPage';
import { BarberPanelPage } from './pages/BarberPanelPage';

export default function App() {
  const route = useHashRoute();

  // Client booking page uses its own distraction-free branded header
  if (route.view === 'booking') {
    return (
      <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#F4F3EF]">
        <BookingPage slug={route.slug} />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0D] text-[#F4F3EF] flex flex-col">
      <Navbar route={route} />
      <div className="flex-1">
        {route.view === 'home' && <HomePage />}
        {route.view === 'registro' && <RegisterPage />}
        {route.view === 'admin' && <AdminPage />}
        {route.view === 'panel' && <BarberPanelPage prefillSlug={route.prefillSlug} />}
      </div>
    </div>
  );
}
