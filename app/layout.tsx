import type { Metadata } from 'next';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Our0b0r0s — Pilotage de Prospection Terrain Multimodale & Multi-Cibles',
  description:
    'Outil PC local pour recenser, planifier, optimiser, mémoriser et débriefer ses tournées de prospection terrain (Marche, Vélo, Voiture) par profil cible.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className="dark">
      <body className="antialiased bg-zinc-950 text-zinc-100 selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
