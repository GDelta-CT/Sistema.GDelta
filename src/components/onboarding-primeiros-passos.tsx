'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle, ArrowRight, Rocket } from '@phosphor-icons/react';
import { DEMO } from '@/lib/demo/mode';
import { listarClientes } from '@/lib/supabase/clientes';
import { listarVeiculos } from '@/lib/supabase/veiculos';
import { listarOrcamentos } from '@/lib/supabase/orcamentos';

type Estado = 'carregando' | 'pronto';

/**
 * Guia "primeiros passos" — leva uma oficina NOVA (painel vazio) até o primeiro
 * orçamento com margem ao vivo em ~5 minutos. Aparece só quando incompleto e
 * some sozinho quando os 3 passos estão feitos.
 *
 * Fail-soft: qualquer erro de leitura conta como 0 (o passo fica pendente, nunca
 * quebra a tela). Em modo DEMO o dataset já vem populado → o guia se considera
 * completo e não renderiza (a demo mostra o app cheio, não o onboarding).
 */
export function OnboardingPrimeirosPassos() {
  const [estado, setEstado] = useState<Estado>('carregando');
  const [temCliente, setTemCliente] = useState(false);
  const [temVeiculo, setTemVeiculo] = useState(false);
  const [temOrcamento, setTemOrcamento] = useState(false);

  useEffect(() => {
    let vivo = true;

    if (DEMO) {
      // Demo já vem populado — nada a onboardar.
      setTemCliente(true);
      setTemVeiculo(true);
      setTemOrcamento(true);
      setEstado('pronto');
      return;
    }

    Promise.all([listarClientes(), listarVeiculos(), listarOrcamentos()])
      .then(([c, v, o]) => {
        if (!vivo) return;
        setTemCliente(c.status === 'success' && c.data.length > 0);
        setTemVeiculo(v.status === 'success' && v.data.length > 0);
        setTemOrcamento(o.status === 'success' && o.data.length > 0);
        setEstado('pronto');
      })
      .catch(() => {
        // Fail-soft total: mantém tudo pendente e mostra o guia — nunca quebra.
        if (vivo) setEstado('pronto');
      });

    return () => {
      vivo = false;
    };
  }, []);

  if (estado === 'carregando') return null; // evita flash de layout

  const passos = [
    { href: '/painel/clientes',   titulo: 'Cadastre seu primeiro cliente', desc: 'Quem confia o carro à sua oficina.', feito: temCliente },
    { href: '/painel/veiculos',   titulo: 'Registre o veículo dele',        desc: 'Placa, modelo e cor — a base da OS.', feito: temVeiculo },
    { href: '/painel/orcamentos', titulo: 'Monte o orçamento',              desc: 'E veja o lucro aparecer ao vivo.',    feito: temOrcamento },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  if (feitos === passos.length) return null; // tudo pronto → some

  const proximo = passos.find((p) => !p.feito);

  return (
    <section
      aria-label="Primeiros passos"
      className="mb-8 overflow-hidden rounded-panel border border-primary/25 bg-surface-raised p-6 shadow-lg sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/15"
            aria-hidden
          >
            <Rocket size={24} weight="duotone" />
          </span>
          <div>
            <p className="text-overline uppercase tracking-[0.18em] text-fg-subtle">Primeiros passos</p>
            <h2 className="font-display text-h3 leading-tight text-fg">Seu primeiro orçamento em 5 minutos</h2>
          </div>
        </div>
        <div className="text-right">
          <p className="font-numeric text-body-lg font-semibold text-primary">
            {feitos}
            <span className="text-fg-subtle">/{passos.length}</span>
          </p>
          <p className="text-caption text-fg-subtle">concluídos</p>
        </div>
      </div>

      <div
        className="mt-4 h-1.5 overflow-hidden rounded-pill bg-surface-sunken"
        role="progressbar"
        aria-valuenow={feitos}
        aria-valuemin={0}
        aria-valuemax={passos.length}
        aria-label={`${feitos} de ${passos.length} passos concluídos`}
      >
        <div
          className="h-full rounded-pill bg-primary transition-[width] duration-500 ease-default"
          style={{ width: `${(feitos / passos.length) * 100}%` }}
        />
      </div>

      <ol className="mt-5 space-y-2.5">
        {passos.map((p, i) => {
          const ehProximo = p === proximo;
          return (
            <li key={p.href}>
              <Link
                href={p.href}
                aria-current={ehProximo ? 'step' : undefined}
                className={`group flex min-h-11 items-center gap-3.5 rounded-card border p-3.5 transition-colors duration-150 ease-default ${
                  ehProximo
                    ? 'border-primary/40 bg-primary/5 hover:border-primary'
                    : 'border-border bg-surface hover:border-border-strong'
                }`}
              >
                <span className="shrink-0" aria-hidden>
                  {p.feito ? (
                    <CheckCircle size={26} weight="fill" className="text-success" />
                  ) : (
                    <span
                      className={`flex h-[26px] w-[26px] items-center justify-center rounded-pill border-2 font-numeric text-caption font-semibold ${
                        ehProximo ? 'border-primary text-primary' : 'border-border-strong text-fg-subtle'
                      }`}
                    >
                      {i + 1}
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block font-display text-body font-semibold leading-tight ${
                      p.feito ? 'text-fg-subtle line-through' : 'text-fg'
                    }`}
                  >
                    {p.titulo}
                  </span>
                  <span className="block text-caption text-fg-subtle">{p.desc}</span>
                </span>
                {ehProximo && (
                  <span className="inline-flex shrink-0 items-center gap-1 text-small font-semibold text-primary">
                    Começar
                    <ArrowRight
                      size={16}
                      weight="bold"
                      className="transition-transform duration-150 ease-default group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
