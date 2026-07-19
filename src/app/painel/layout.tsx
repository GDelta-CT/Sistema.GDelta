/**
 * Layout do Painel — host da faixa de MODO DEMO.
 *
 * É um passthrough: renderiza a `DemoBanner` (que só aparece quando
 * `NEXT_PUBLIC_DEMO=1`; caso contrário devolve `null`) acima das páginas do
 * painel. Em produção/dev normal este layout não muda nada visível — a banner
 * vira `null` e o `{children}` continua exatamente como antes. 100% aditivo.
 *
 * Server Component (sem 'use client'): só compõe a árvore.
 */

import type { ReactNode } from 'react';
import { DemoBanner } from '@/components/demo-banner';
import { AppSidebar } from '@/components/app-sidebar';

export default function PainelLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <DemoBanner />
      {/* App Shell: sidebar fixa (≥lg) + conteúdo. No mobile a sidebar some e o
          hub/cards seguem sendo a navegação — aditivo, sem regressão. */}
      <div className="flex min-h-screen">
        <AppSidebar />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </>
  );
}
