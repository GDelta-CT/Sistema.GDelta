'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  House,
  Receipt,
  Funnel,
  Users,
  Car,
  Gauge,
  ClipboardText,
  Package,
  PaintBucket,
  ChartLineUp,
  Target,
  Scales,
  Wallet,
  ClockCountdown,
  Money,
  HandCoins,
  Storefront,
  FileText,
  SignOut,
  type Icon,
} from '@phosphor-icons/react';
import { BrandMark } from '@/components/brand';
import { sair as sairSessao } from '@/lib/demo/session';

/**
 * App Shell Eita Gestão — a barra lateral fixa do painel (desktop, ≥lg).
 *
 * Estrutura inspirada no padrão sidebar-com-grupos que o fundador aprovou
 * (navegação agrupada + ícones + estado ativo + usuário no rodapé), vestida com
 * a IDENTIDADE Eita do design system: verde-floresta via tokens, Figtree na
 * marca, overlines como etiquetas de grupo, trilho aceso no item ativo (a
 * "luz do painel de instrumentos"). Nada de cor crua — só tokens.
 *
 * Mobile (<lg): oculta — o hub continua sendo a navegação (cards) e cada tela
 * tem o "Voltar ao painel". Zero regressão; o shell é aditivo.
 */

type ItemNav = { href: string; rotulo: string; Icone: Icon };
type GrupoNav = { rotulo: string; itens: ItemNav[] };

const GRUPOS: GrupoNav[] = [
  {
    rotulo: 'Comercial',
    itens: [
      { href: '/painel/orcamentos', rotulo: 'Orçamentos', Icone: Receipt },
      { href: '/painel/comercial', rotulo: 'Pipeline', Icone: Funnel },
      { href: '/painel/clientes', rotulo: 'Clientes', Icone: Users },
      { href: '/painel/veiculos', rotulo: 'Veículos', Icone: Car },
    ],
  },
  {
    rotulo: 'Produção',
    itens: [
      { href: '/painel/patio', rotulo: 'Pátio', Icone: Gauge },
      { href: '/painel/os', rotulo: 'Ordens de serviço', Icone: ClipboardText },
      { href: '/painel/estoque', rotulo: 'Estoque', Icone: Package },
      { href: '/painel/tintas', rotulo: 'Tintas', Icone: PaintBucket },
    ],
  },
  {
    rotulo: 'Financeiro',
    itens: [
      { href: '/painel/financeiro', rotulo: 'Visão geral', Icone: ChartLineUp },
      { href: '/painel/kpis', rotulo: 'KPIs', Icone: Target },
      { href: '/painel/dre', rotulo: 'DRE', Icone: Scales },
      { href: '/painel/fluxo', rotulo: 'Fluxo de caixa', Icone: Wallet },
      { href: '/painel/aging', rotulo: 'Aging', Icone: ClockCountdown },
      { href: '/painel/despesas', rotulo: 'Despesas', Icone: Money },
      { href: '/painel/receber', rotulo: 'A receber', Icone: HandCoins },
      { href: '/painel/fornecedores', rotulo: 'Fornecedores', Icone: Storefront },
      { href: '/painel/notas', rotulo: 'Notas fiscais', Icone: FileText },
    ],
  },
];

function ItemLink({ item, ativo }: { item: ItemNav; ativo: boolean }) {
  const { Icone } = item;
  return (
    <Link
      href={item.href}
      data-control
      aria-current={ativo ? 'page' : undefined}
      className={`group relative flex min-h-11 items-center gap-2.5 rounded-control px-3 py-2 text-small font-medium transition-colors duration-150 ease-default ${
        ativo
          ? 'bg-primary/10 text-primary'
          : 'text-fg-muted hover:bg-surface-sunken hover:text-fg'
      }`}
    >
      {/* Trilho aceso do item ativo — a luz do painel. */}
      <span
        aria-hidden
        className={`absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-pill bg-primary transition-opacity duration-150 ease-default ${
          ativo ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <Icone
        size={19}
        weight={ativo ? 'fill' : 'duotone'}
        aria-hidden
        className={ativo ? 'text-primary' : 'text-fg-subtle transition-colors duration-150 ease-default group-hover:text-fg-muted'}
      />
      <span className="truncate">{item.rotulo}</span>
    </Link>
  );
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const inicioAtivo = pathname === '/painel';

  return (
    <aside
      aria-label="Navegação do sistema"
      className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface lg:flex"
    >
      {/* Marca — o cabeçalho do instrumento. */}
      <Link
        href="/painel"
        className="flex items-center gap-2.5 border-b border-border px-4 py-4 transition-colors duration-150 ease-default hover:bg-surface-sunken"
      >
        <BrandMark className="h-8" alt="" />
        <span className="min-w-0">
          <span className="block font-display text-body-lg font-bold leading-none text-fg">Eita</span>
          <span className="block text-overline uppercase tracking-[0.12em] text-fg-subtle">Gestão</span>
        </span>
      </Link>

      <nav className="flex-1 space-y-5 px-2 py-4">
        <ItemLink item={{ href: '/painel', rotulo: 'Início', Icone: House }} ativo={inicioAtivo} />

        {GRUPOS.map((g) => (
          <div key={g.rotulo}>
            <p className="mb-1.5 px-3 text-overline uppercase tracking-[0.12em] text-fg-subtle">
              {g.rotulo}
            </p>
            <ul className="space-y-0.5">
              {g.itens.map((item) => (
                <li key={item.href}>
                  <ItemLink item={item} ativo={pathname.startsWith(item.href)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Rodapé — saída limpa. */}
      <div className="border-t border-border p-2">
        <button
          onClick={() => void sairSessao(router)}
          className="flex w-full min-h-11 items-center gap-2.5 rounded-control px-3 py-2 text-small font-medium text-fg-muted transition-colors duration-150 ease-default hover:bg-surface-sunken hover:text-fg"
        >
          <SignOut size={19} weight="duotone" aria-hidden className="text-fg-subtle" />
          Sair
        </button>
      </div>
    </aside>
  );
}
