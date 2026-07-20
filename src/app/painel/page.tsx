'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Users,
  Car,
  Receipt,
  ClipboardText,
  FileText,
  ChartLineUp,
  Target,
  Funnel,
  Scales,
  Money,
  Storefront,
  ClockCountdown,
  Wallet,
  Package,
  PaintBucket,
  Gauge,
  SignOut,
  ArrowRight,
  Buildings,
  WarningCircle,
  type Icon,
} from '@phosphor-icons/react';
import { getSupabase } from '@/lib/supabase/client';
import { DEMO, DEMO_IDENTIDADE } from '@/lib/demo/mode';
import { sair as sairSessao } from '@/lib/demo/session';
import { BrandMark } from '@/components/brand';
import { PainelSkeleton } from '@/components/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { OnboardingPrimeirosPassos } from '@/components/onboarding-primeiros-passos';

type Estado = 'carregando' | 'pronto';
type Oficina = { id: string; nome: string };

/** Lê (sem validar assinatura) o oficina_id que o SERVIDOR carimbou no JWT. */
function lerOficinaIdDoJWT(token: string): string | null {
  try {
    const base = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base)) as Record<string, unknown>;
    return typeof payload.oficina_id === 'string' ? payload.oficina_id : null;
  } catch {
    return null;
  }
}

export default function PainelPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>(DEMO ? 'pronto' : 'carregando');
  const [oficinas, setOficinas] = useState<Oficina[]>(
    DEMO ? [{ id: DEMO_IDENTIDADE.oficinaId, nome: DEMO_IDENTIDADE.oficinaNome }] : []
  );
  const [oficinaIdJWT, setOficinaIdJWT] = useState<string | null>(DEMO ? DEMO_IDENTIDADE.oficinaId : null);
  const [email, setEmail] = useState<string | null>(DEMO ? DEMO_IDENTIDADE.email : null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    // MODO DEMO: identidade fake + oficina demo, sem tocar no Supabase nem
    // redirecionar. O painel abre direto para a apresentação.
    if (DEMO) return;
    const sb = getSupabase();
    sb.auth.getSession().then(async ({ data }) => {
      const sessao = data.session;
      if (!sessao) {
        router.replace('/login');
        return;
      }
      setEmail(sessao.user.email ?? null);
      setOficinaIdJWT(lerOficinaIdDoJWT(sessao.access_token));

      const { data: rows, error } = await sb.from('oficinas').select('id, nome').returns<Oficina[]>();
      if (error) setErro('Não foi possível carregar os dados. Tente de novo.');
      else setOficinas(rows ?? []);
      setEstado('pronto');
    })
      .catch(() => router.replace('/login'));
  }, [router]);

  async function sair() {
    // Consciente do modo demo: em produção faz signOut real e vai para /login;
    // em demo apenas volta para a home (não há sessão real para encerrar).
    await sairSessao(router);
  }

  if (estado === 'carregando') {
    return <PainelSkeleton maxWidth="max-w-5xl" />;
  }

  type NavItem = { href: string; titulo: string; desc: string; Icone: Icon };
  type GrupoNav = { dominio: string; itens: NavItem[] };

  // A casa organizada por domínio — o mesmo mapa mental da sidebar, para o
  // dono achar cada instrumento sem procurar.
  const grupos: GrupoNav[] = [
    {
      dominio: 'Comercial',
      itens: [
        {
          href: '/painel/orcamentos',
          titulo: 'Orçamentos',
          desc: 'Monte propostas e veja o lucro em tempo real.',
          Icone: Receipt,
        },
        {
          href: '/painel/comercial',
          titulo: 'Funil comercial',
          desc: 'Conversão e ticket médio dos orçamentos, por canal.',
          Icone: Funnel,
        },
        {
          href: '/painel/clientes',
          titulo: 'Clientes',
          desc: 'Cadastro e histórico de quem confia na sua oficina.',
          Icone: Users,
        },
        {
          href: '/painel/veiculos',
          titulo: 'Veículos',
          desc: 'Placas, modelos e o dono de cada carro.',
          Icone: Car,
        },
      ],
    },
    {
      dominio: 'Financeiro',
      itens: [
        {
          href: '/painel/financeiro',
          titulo: 'Financeiro',
          desc: 'KPIs, funil e ranking — o pulso do faturamento.',
          Icone: ChartLineUp,
        },
        {
          href: '/painel/kpis',
          titulo: 'KPIs',
          desc: 'Os 9 indicadores estratégicos com metas e semáforo.',
          Icone: Target,
        },
        {
          href: '/painel/dre',
          titulo: 'DRE',
          desc: 'Demonstração de resultado — a linguagem do contador.',
          Icone: Scales,
        },
        {
          href: '/painel/fluxo',
          titulo: 'Fluxo de caixa',
          desc: 'Projeção semanal — evita o saldo negativo.',
          Icone: Wallet,
        },
        {
          href: '/painel/aging',
          titulo: 'Vencimentos',
          desc: 'Idade de recebíveis e pagáveis, por faixa.',
          Icone: ClockCountdown,
        },
        {
          href: '/painel/despesas',
          titulo: 'Despesas',
          desc: 'Custos fixos e variáveis, por categoria.',
          Icone: Money,
        },
        {
          href: '/painel/fornecedores',
          titulo: 'Fornecedores',
          desc: 'Contas a pagar com status e vencimento.',
          Icone: Storefront,
        },
        {
          href: '/painel/notas',
          titulo: 'Notas fiscais',
          desc: 'NFS-e e NF-e emitidas a partir das OS.',
          Icone: FileText,
        },
      ],
    },
    {
      dominio: 'Operação',
      itens: [
        {
          href: '/painel/patio',
          titulo: 'Pátio',
          desc: 'A jornada da OS: da fila até a entrega, com dias na oficina.',
          Icone: Gauge,
        },
        {
          href: '/painel/os',
          titulo: 'Ordens de serviço',
          desc: 'Acompanhe a produção das OS aprovadas.',
          Icone: ClipboardText,
        },
        {
          href: '/painel/estoque',
          titulo: 'Estoque',
          desc: 'Peças e materiais, com alerta de estoque baixo.',
          Icone: Package,
        },
        {
          href: '/painel/tintas',
          titulo: 'Tintas',
          desc: 'Fórmulas de cor custeadas por grama — margem honesta.',
          Icone: PaintBucket,
        },
      ],
    },
  ];

  // Nome da oficina ativa (a carimbada na sessão; senão, a primeira liberada).
  const oficinaAtual = oficinas.find((o) => o.id === oficinaIdJWT) ?? oficinas[0] ?? null;

  return (
    <main className="relative isolate mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-12">
      {/* Wash de profundidade da marca — gradiente sutilíssimo via token (só
          opacidade sobre --primary), decorativo, atrás de todo o conteúdo. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-[radial-gradient(ellipse_80%_100%_at_50%_0%,color-mix(in_oklch,var(--primary)_7%,transparent),transparent_75%)]"
      />

      {/* Exceção consciente do hub: este é o "home" do painel, não uma tela de
          conteúdo. O cabeçalho compõe BrandMark + boas-vindas em vez do
          PageHeader (overline/título/descrição) usado nas telas internas —
          mantendo o mesmo tratamento de overline (text-overline, 0.12em). */}
      <header className="mb-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-5">
        <div className="flex items-center gap-3.5">
          {/* Símbolo da marca; o texto "Eita Gestão" ao lado já nomeia → decorativo. */}
          <BrandMark className="h-11" alt="" />
          <div className="min-w-0">
            <p className="text-overline uppercase tracking-[0.12em] text-fg-subtle">Eita Gestão · Painel</p>
            <h1 className="font-display text-h1 leading-none text-fg">Bem-vindo de volta</h1>
            {email && (
              <p className="mt-1.5 truncate text-small text-fg-muted">
                Tudo da oficina, num só lugar — <span className="font-medium text-fg">{email}</span>
              </p>
            )}
          </div>
        </div>
        <button
          onClick={sair}
          className="group inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-4 py-2 text-small font-medium text-fg-muted shadow-xs transition-colors duration-150 ease-default hover:border-border-strong hover:text-fg active:scale-[0.98]"
        >
          <SignOut size={18} weight="bold" className="text-fg-subtle transition-colors duration-150 ease-default group-hover:text-fg" aria-hidden />
          Sair
        </button>
      </header>

      <OnboardingPrimeirosPassos />

      <nav aria-label="Navegação do painel" className="mb-8 space-y-8">
        {grupos.map(({ dominio, itens }) => (
          <section key={dominio} aria-label={dominio}>
            {/* Header de seção discreto: overline + régua. */}
            <div className="mb-3.5 flex items-center gap-3">
              <h2 className="shrink-0 text-overline uppercase tracking-[0.12em] text-fg-subtle">
                {dominio}
              </h2>
              <span aria-hidden className="h-px flex-1 bg-border" />
            </div>
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {itens.map(({ href, titulo, desc, Icone }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="group relative flex h-full min-h-11 flex-col gap-3 overflow-hidden rounded-card border border-border bg-surface p-5 shadow-sm transition-[transform,border-color] duration-200 ease-default hover:-translate-y-1 hover:border-primary hover:shadow-lg active:translate-y-0 active:shadow-md"
                  >
                    {/* Brilho da marca no canto — decorativo, só opacidade. */}
                    <span
                      aria-hidden
                      className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-pill bg-primary opacity-0 blur-2xl transition-opacity duration-200 ease-default group-hover:opacity-10"
                    />
                    <span
                      className="flex h-11 w-11 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/10 transition-colors duration-200 ease-default group-hover:bg-primary/15 group-hover:ring-primary/25"
                      aria-hidden
                    >
                      <Icone size={24} weight="duotone" />
                    </span>
                    <span className="flex items-center gap-1.5 font-display text-h3 leading-tight text-fg transition-colors duration-200 ease-default group-hover:text-primary">
                      {titulo}
                      <ArrowRight
                        size={18}
                        weight="bold"
                        className="-translate-x-1 opacity-0 transition-[transform,opacity] duration-200 ease-default group-hover:translate-x-0 group-hover:opacity-100"
                        aria-hidden
                      />
                    </span>
                    <span className="text-caption leading-relaxed text-fg-subtle">{desc}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <section className="rounded-panel border border-border bg-surface-raised p-6 shadow-lg sm:p-7">
        <p className="mb-5 text-overline uppercase tracking-[0.12em] text-fg-subtle">Sessão</p>

        <dl className="grid gap-5 sm:grid-cols-2">
          <div className="rounded-card border border-border bg-surface p-5 shadow-xs">
            <dt className="text-caption uppercase tracking-wide text-fg-subtle">Logado como</dt>
            <dd className="mt-1.5 break-all text-small text-fg">{email}</dd>
          </div>
          <div className="rounded-card border border-border bg-surface p-5 shadow-xs">
            <dt className="text-caption uppercase tracking-wide text-fg-subtle">Sua oficina</dt>
            <dd className="mt-1.5 break-words text-small font-medium text-fg">
              {oficinaAtual?.nome ?? '—'}
            </dd>
          </div>
        </dl>

        <div className="mt-7 border-t border-border pt-6">
          <div className="mb-4 flex items-center gap-2">
            <Buildings size={18} weight="duotone" className="shrink-0 text-fg-muted" aria-hidden />
            <p className="text-small font-medium text-fg">Oficinas no seu acesso</p>
          </div>
          {erro && (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-card border border-danger/30 bg-danger-tint px-4 py-3 text-small text-danger"
            >
              <WarningCircle size={18} weight="fill" className="shrink-0" aria-hidden />
              {erro}
            </p>
          )}
          {oficinas.length === 0 ? (
            !erro && (
              <EmptyState
                icon={Buildings}
                titulo="Nenhuma oficina por aqui ainda"
                descricao="Quando uma oficina for liberada para o seu acesso, ela aparece nesta lista."
              />
            )
          ) : (
            <ul className="space-y-2">
              {oficinas.map((o) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface px-4 py-3 shadow-xs transition-colors duration-150 ease-default hover:border-border-strong"
                >
                  <span className="flex items-center gap-2 text-small font-medium text-fg">
                    <Buildings size={16} weight="duotone" className="shrink-0 text-primary" aria-hidden />
                    {o.nome}
                  </span>
                  {o.id === oficinaIdJWT && (
                    <span className="rounded-pill bg-primary/10 px-2 py-0.5 text-caption font-medium text-primary">
                      Ativa
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
