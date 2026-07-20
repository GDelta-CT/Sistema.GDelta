/**
 * ConfigFiscalCard — card colapsável com a CONFIGURAÇÃO FISCAL do prestador.
 *
 * É ONDE o dono preenche os dados municipais que a NFS-e exige da oficina (CNPJ,
 * inscrição municipal, município IBGE, item da lista de serviço, alíquota ISS,
 * etc.). Lê (obterConfigFiscal) e grava (salvarConfigFiscal) — nenhum segredo
 * passa por aqui: o TOKEN do agregador vive só no servidor.
 *
 * Honestidade: um aviso no topo deixa claro que a emissão real depende do
 * certificado A1 + CNPJ registrados no agregador (Focus NFe); este formulário é
 * o "onde preencher quando tiver". Estados sempre tratados: carregando · erro
 * (com repetir) · pronto · salvando · aviso pós-salvar.
 *
 * Segue o design system: toque >= 44px (min-h-11), só tokens, sem cor crua, sem
 * emoji, PT-BR. É 'use client' porque tem estado e efeito de carga.
 */

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  Gear,
  CaretDown,
  WarningCircle,
  CheckCircle,
  Info,
  ArrowClockwise,
  ShieldWarning,
} from '@phosphor-icons/react';
import { DEMO } from '@/lib/demo/mode';
import {
  obterConfigFiscal,
  salvarConfigFiscal,
  type ConfigFiscal,
} from '@/lib/supabase/oficina-fiscal';
import type { AmbienteFiscal } from '@/lib/fiscal/types';
import { StatusChip } from '@/components/ui/status-chip';

type Estado = 'carregando' | 'pronto' | 'erro';

/** Espelho do ConfigFiscal em strings — o que os inputs de fato editam. */
type Form = {
  cnpj: string;
  razao_social: string;
  inscricao_municipal: string;
  municipio_ibge: string;
  item_lista_servico: string;
  codigo_tributario_municipio: string;
  aliquota_iss_pct: string;
  iss_retido: boolean;
  discriminacao_padrao: string;
  fiscal_ambiente: AmbienteFiscal;
};

const VAZIO: Form = {
  cnpj: '',
  razao_social: '',
  inscricao_municipal: '',
  municipio_ibge: '',
  item_lista_servico: '',
  codigo_tributario_municipio: '',
  aliquota_iss_pct: '',
  iss_retido: false,
  discriminacao_padrao: '',
  fiscal_ambiente: 'homologacao',
};

/** ConfigFiscal (do banco) → Form (strings da UI). */
function paraForm(c: ConfigFiscal): Form {
  return {
    cnpj: c.cnpj ?? '',
    razao_social: c.razao_social ?? '',
    inscricao_municipal: c.inscricao_municipal ?? '',
    municipio_ibge: c.municipio_ibge ?? '',
    item_lista_servico: c.item_lista_servico ?? '',
    codigo_tributario_municipio: c.codigo_tributario_municipio ?? '',
    aliquota_iss_pct: c.aliquota_iss_pct === null ? '' : String(c.aliquota_iss_pct).replace('.', ','),
    iss_retido: c.iss_retido,
    discriminacao_padrao: c.discriminacao_padrao ?? '',
    fiscal_ambiente: c.fiscal_ambiente,
  };
}

/** Form (strings da UI) → ConfigFiscal (a camada de dados ainda normaliza). */
function paraConfig(f: Form): ConfigFiscal {
  const t = (s: string): string | null => {
    const v = s.trim();
    return v === '' ? null : v;
  };
  const bruto = f.aliquota_iss_pct.trim();
  const aliquota = bruto === '' ? null : Number(bruto.replace(',', '.'));
  return {
    cnpj: t(f.cnpj),
    razao_social: t(f.razao_social),
    inscricao_municipal: t(f.inscricao_municipal),
    municipio_ibge: t(f.municipio_ibge),
    item_lista_servico: t(f.item_lista_servico),
    codigo_tributario_municipio: t(f.codigo_tributario_municipio),
    aliquota_iss_pct: aliquota !== null && Number.isFinite(aliquota) ? aliquota : null,
    iss_retido: f.iss_retido,
    discriminacao_padrao: t(f.discriminacao_padrao),
    fiscal_ambiente: f.fiscal_ambiente,
  };
}

/** Classe única dos inputs (toque >= 44px, só tokens). */
const inputCls =
  'min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors focus:border-primary';

/** Campo rotulado: label + controle + dica opcional. */
function Campo({ label, dica, children }: { label: string; dica?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-caption font-medium text-fg-muted">{label}</span>
      {children}
      {dica && <span className="text-caption text-fg-subtle">{dica}</span>}
    </label>
  );
}

type Aviso = { tom: 'sucesso' | 'info' | 'erro'; texto: string };

const avisoClasse: Record<Aviso['tom'], string> = {
  sucesso: 'border-success/30 bg-success-tint text-success',
  info: 'border-border bg-surface-sunken text-fg-muted',
  erro: 'border-danger/30 bg-danger-tint text-danger',
};

export function ConfigFiscalCard() {
  const [estado, setEstado] = useState<Estado>('carregando');
  const [erroCarregar, setErroCarregar] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState<Form>(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      setEstado('carregando');
      setErroCarregar(null);
      const r = await obterConfigFiscal();
      if (!vivo) return;
      if (r.status === 'success') {
        setForm(paraForm(r.data));
        setEstado('pronto');
      } else if (r.status === 'empty') {
        setForm(VAZIO);
        setEstado('pronto');
      } else {
        setErroCarregar(r.message);
        setEstado('erro');
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  // Trio mínimo que o agregador exige do prestador (CNPJ + inscrição + município).
  const completa =
    form.cnpj.trim() !== '' &&
    form.inscricao_municipal.trim() !== '' &&
    form.municipio_ibge.trim() !== '';

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  async function salvar() {
    if (salvando) return;
    setSalvando(true);
    setAviso(null);
    const r = await salvarConfigFiscal(paraConfig(form));
    setSalvando(false);
    if (r.status === 'success') {
      setForm(paraForm(r.data));
      setAviso(
        DEMO
          ? { tom: 'info', texto: 'Modo demonstração: a configuração não é salva de verdade.' }
          : { tom: 'sucesso', texto: 'Configuração fiscal salva.' }
      );
    } else {
      setAviso({
        tom: 'erro',
        texto: r.status === 'error' ? r.message : 'Não foi possível salvar a configuração fiscal.',
      });
    }
  }

  return (
    <section className="mb-6 overflow-hidden rounded-panel border border-primary/25 bg-surface-raised shadow-sm">
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex w-full items-center gap-3 px-6 py-4 text-left transition-colors hover:bg-surface-sunken/50"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
          <Gear size={22} weight="duotone" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-body font-semibold text-fg">Configuração fiscal</span>
          <span className="block text-caption text-fg-subtle">
            Dados da oficina que a NFS-e exige — CNPJ, inscrição municipal, ISS.
          </span>
        </span>
        {estado === 'pronto' && (
          <StatusChip tone={completa ? 'success' : 'neutral'} icon={completa ? CheckCircle : Info}>
            {completa ? 'Preenchida' : 'Incompleta'}
          </StatusChip>
        )}
        <CaretDown
          size={18}
          weight="bold"
          aria-hidden
          className={`shrink-0 text-fg-subtle transition-transform ${aberto ? 'rotate-180' : ''}`}
        />
      </button>

      {aberto && (
        <div className="border-t border-border p-6">
          {/* Aviso honesto: sem certificado no agregador, isto é só o "onde preencher". */}
          <p className="mb-5 flex items-start gap-2 rounded-card border border-border bg-surface-sunken px-4 py-3 text-caption leading-relaxed text-fg-muted">
            <Info size={16} weight="fill" aria-hidden className="mt-0.5 shrink-0 text-primary" />
            <span>
              A emissão real depende do <span className="text-fg">certificado A1 + CNPJ</span>{' '}
              registrados no agregador (Focus NFe). Preencha aqui quando tiver — estes campos vão
              junto na NFS-e; o token do agregador fica só no servidor.
            </span>
          </p>

          {estado === 'carregando' ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-11 animate-pulse rounded-control bg-surface-sunken" />
              <div className="h-11 animate-pulse rounded-control bg-surface-sunken" />
              <div className="h-11 w-2/3 animate-pulse rounded-control bg-surface-sunken" />
            </div>
          ) : estado === 'erro' ? (
            <div className="flex flex-col items-start gap-3 rounded-card border border-danger/30 bg-danger-tint px-4 py-3">
              <p role="alert" className="flex items-center gap-2 text-small text-danger">
                <WarningCircle size={18} weight="fill" aria-hidden className="shrink-0" />
                {erroCarregar ?? 'Não foi possível carregar a configuração fiscal.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  // Recarrega remontando o efeito via reset de estado.
                  setEstado('carregando');
                  setErroCarregar(null);
                  obterConfigFiscal().then((r) => {
                    if (r.status === 'success') {
                      setForm(paraForm(r.data));
                      setEstado('pronto');
                    } else if (r.status === 'empty') {
                      setForm(VAZIO);
                      setEstado('pronto');
                    } else {
                      setErroCarregar(r.message);
                      setEstado('erro');
                    }
                  });
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-small font-medium text-fg-muted transition-colors hover:border-primary hover:text-primary"
              >
                <ArrowClockwise size={16} weight="bold" aria-hidden />
                Tentar de novo
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Campo label="CNPJ">
                  <input
                    value={form.cnpj}
                    onChange={(e) => set('cnpj', e.target.value)}
                    placeholder="00.000.000/0000-00"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label="CNPJ da oficina"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Razão social">
                  <input
                    value={form.razao_social}
                    onChange={(e) => set('razao_social', e.target.value)}
                    placeholder="Nome da empresa"
                    autoComplete="off"
                    aria-label="Razão social"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Inscrição municipal">
                  <input
                    value={form.inscricao_municipal}
                    onChange={(e) => set('inscricao_municipal', e.target.value)}
                    placeholder="Número na prefeitura"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label="Inscrição municipal"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Município (código IBGE)" dica="7 dígitos — ex.: 3550308 (São Paulo).">
                  <input
                    value={form.municipio_ibge}
                    onChange={(e) => set('municipio_ibge', e.target.value)}
                    placeholder="0000000"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label="Código IBGE do município"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Item da lista de serviço" dica="LC 116/2003 — ex.: 14.01 (funilaria/pintura).">
                  <input
                    value={form.item_lista_servico}
                    onChange={(e) => set('item_lista_servico', e.target.value)}
                    placeholder="14.01"
                    autoComplete="off"
                    aria-label="Item da lista de serviço"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Código tributário do município" dica="Como a sua prefeitura codifica o serviço.">
                  <input
                    value={form.codigo_tributario_municipio}
                    onChange={(e) => set('codigo_tributario_municipio', e.target.value)}
                    placeholder="Opcional"
                    autoComplete="off"
                    aria-label="Código tributário do município"
                    className={inputCls}
                  />
                </Campo>
                <Campo label="Alíquota ISS (%)">
                  <div className="flex min-h-11 items-center rounded-control border border-border bg-surface px-3 focus-within:border-primary">
                    <input
                      value={form.aliquota_iss_pct}
                      onChange={(e) => set('aliquota_iss_pct', e.target.value)}
                      placeholder="0,00"
                      inputMode="decimal"
                      aria-label="Alíquota de ISS em porcentagem"
                      className="min-w-0 flex-1 bg-transparent py-2 text-right font-numeric text-small text-fg outline-none"
                    />
                    <span className="pl-2 text-small text-fg-subtle">%</span>
                  </div>
                </Campo>

                {/* ISS retido: toggle (sem digitar). */}
                <Campo label="ISS retido pelo tomador">
                  <button
                    type="button"
                    onClick={() => set('iss_retido', !form.iss_retido)}
                    role="switch"
                    aria-checked={form.iss_retido}
                    className={`inline-flex min-h-11 items-center gap-2 rounded-control border px-3 py-2 text-small font-medium transition-colors ${
                      form.iss_retido
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-fg-muted hover:border-border-strong'
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`h-2.5 w-2.5 rounded-pill ${form.iss_retido ? 'bg-primary' : 'bg-border-strong'}`}
                    />
                    {form.iss_retido ? 'Sim, o tomador retém o ISS' : 'Não — a oficina recolhe o ISS'}
                  </button>
                </Campo>
              </div>

              <Campo label="Discriminação padrão" dica="Texto que descreve o serviço na nota (pode ajustar por OS depois).">
                <textarea
                  value={form.discriminacao_padrao}
                  onChange={(e) => set('discriminacao_padrao', e.target.value)}
                  placeholder="Ex.: Serviços de funilaria e pintura automotiva."
                  rows={3}
                  aria-label="Discriminação padrão do serviço"
                  className="w-full resize-y rounded-control border border-border bg-surface px-3 py-2 text-small leading-relaxed text-fg outline-none transition-colors focus:border-primary"
                />
              </Campo>

              {/* Ambiente: homologação x produção (toggle, com aviso honesto). */}
              <div className="space-y-2">
                <span className="text-caption font-medium text-fg-muted">Ambiente de emissão</span>
                <div className="flex flex-wrap gap-2">
                  {(['homologacao', 'producao'] as AmbienteFiscal[]).map((amb) => (
                    <button
                      key={amb}
                      type="button"
                      onClick={() => set('fiscal_ambiente', amb)}
                      aria-pressed={form.fiscal_ambiente === amb}
                      className={`inline-flex min-h-11 items-center rounded-control border px-4 text-small font-medium transition-colors ${
                        form.fiscal_ambiente === amb
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-fg-muted hover:border-border-strong'
                      }`}
                    >
                      {amb === 'homologacao' ? 'Homologação (teste)' : 'Produção (real)'}
                    </button>
                  ))}
                </div>
                {form.fiscal_ambiente === 'producao' && (
                  <p
                    role="status"
                    className="flex items-start gap-2 rounded-card border border-warning/30 bg-warning-tint px-3 py-2 text-caption text-warning"
                  >
                    <ShieldWarning size={15} weight="fill" aria-hidden className="mt-0.5 shrink-0" />
                    Produção emite de verdade: as notas valem fiscalmente e vão para a prefeitura.
                  </p>
                )}
              </div>

              {aviso && (
                <p
                  role={aviso.tom === 'erro' ? 'alert' : 'status'}
                  className={`flex items-center gap-2 rounded-card border px-4 py-3 text-small ${avisoClasse[aviso.tom]}`}
                >
                  {aviso.tom === 'sucesso' ? (
                    <CheckCircle size={17} weight="fill" aria-hidden className="shrink-0" />
                  ) : aviso.tom === 'erro' ? (
                    <WarningCircle size={17} weight="fill" aria-hidden className="shrink-0" />
                  ) : (
                    <Info size={17} weight="fill" aria-hidden className="shrink-0" />
                  )}
                  {aviso.texto}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={salvar}
                  disabled={salvando}
                  className="inline-flex min-h-11 items-center gap-2 rounded-control bg-primary px-5 text-small font-semibold text-on-primary shadow-sm transition-[background-color,box-shadow,transform] duration-150 ease-default hover:bg-primary-hover hover:shadow-md active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {salvando ? 'Salvando…' : 'Salvar configuração'}
                </button>
                {!completa && (
                  <span className="text-caption text-fg-subtle">
                    CNPJ, inscrição municipal e município são obrigatórios para emitir.
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
