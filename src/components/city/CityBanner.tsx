import React from 'react'
import { cn } from '@/lib/utils'

/**
 * Identidade visual por cidade (estrutura para o Borali multicidades).
 *
 * A personalização regional de cada município (capa, mensagem de boas-vindas,
 * bairros atendidos, banners promocionais, campanhas/eventos) deve ser
 * resolvida AQUI, por slug de cidade, mantendo a identidade institucional da
 * marca (azul #1754AE, vermelho #E63239, slogan e tipografia) intacta.
 *
 * Cidades sem fotografia cadastrada caem no degradê azul institucional.
 */

// Capas oficiais empacotadas pelo bundler, organizadas por slug de cidade —
// nada de URL externa. O arquivo é o binário EXATAMENTE como salvo pelo
// upload (o ambiente não permite copiar/renomear/converter binário), por isso
// o nome hash image-c3314.png em vez de public/images/cities/obidos.webp.
// Óbidos-PA: fotografia aérea oficial (orla, igreja matriz e rio Amazonas).
const obidosCapa = new URL('../assets/image-c3314.png', import.meta.url).href

export interface CityVisualTheme {
  /** Fotografia de capa oficial da cidade (import/bundler ou futura URL do backend). */
  coverImage?: string
  /** Foco do enquadramento da foto (object-position) por breakpoint. */
  coverPosition: { base: string; md: string }
  /** Mensagem de boas-vindas exibida sobre o banner. */
  welcomeMessage: string
  /** Rótulo curto da região, exibido em destaque discreto. */
  regionLabel: string
  /** Bairros atendidos (estrutura preparada; ainda sem dados cadastrados). */
  neighborhoods: string[]
  /** Banners promocionais regionais (estrutura preparada; home usa os pilotos). */
  promotionalBanners: { title: string; description: string }[]
  /** Campanhas/eventos regionais (estrutura preparada; ainda sem dados). */
  campaigns: { title: string; description: string }[]
}

const defaultTheme: Omit<CityVisualTheme, 'coverImage'> = {
  coverPosition: { base: 'center', md: 'center' },
  welcomeMessage: 'O comércio local na palma da sua mão',
  regionLabel: '',
  neighborhoods: [],
  promotionalBanners: [],
  campaigns: [],
}

/** Temas visuais por slug de cidade. Óbidos é a primeira cidade pilotada. */
const cityThemes: Record<string, Partial<CityVisualTheme>> = {
  obidos: {
    coverImage: obidosCapa,
    coverPosition: { base: '42% 62%', md: 'center 55%' },
    welcomeMessage: 'O comércio local de Óbidos na palma da sua mão',
    regionLabel: 'Baixo Amazonas · Pará',
    neighborhoods: [],
    promotionalBanners: [],
    campaigns: [],
  },
}

export function getCityVisualTheme(slug?: string | null): CityVisualTheme {
  const theme = (slug && cityThemes[slug.toLowerCase()]) || {}
  return { ...defaultTheme, ...theme }
}

/** Verdadeiro quando a cidade tem fotografia de capa empacotada/cadastrada. */
export function hasCityCover(
  theme: CityVisualTheme,
): theme is CityVisualTheme & { coverImage: string } {
  return typeof theme.coverImage === 'string' && theme.coverImage.length > 0
}

interface CityBannerProps {
  /** Nome de exibição da cidade, ex.: "Óbidos - PA". */
  cityName: string
  /** Slug da cidade usada para resolver o tema visual. */
  citySlug: string
  /** Texto de boas-vindas (sobrepõe o tema, se informado). */
  welcomeMessage?: string
  /** Valor e handlers do campo de busca integrado ao banner. */
  searchValue: string
  onSearchChange: (value: string) => void
  onSearchClear: () => void
  className?: string
}

export const CityBanner: React.FC<CityBannerProps> = ({
  cityName,
  citySlug,
  welcomeMessage,
  searchValue,
  onSearchChange,
  onSearchClear,
  className,
}) => {
  const theme = getCityVisualTheme(citySlug)
  const message = welcomeMessage || theme.welcomeMessage
  const hasCover = hasCityCover(theme)

  return (
    <section
      className={cn('relative overflow-hidden bg-[#1754AE]', className)}
      aria-label={`Capa de ${cityName}`}
    >
      {/* Fotografia de capa — usa o tema estático da cidade (sem esperar o
          backend), por isso aparece já durante o carregamento dos dados. */}
      {hasCover && (
        <img
          src={theme.coverImage}
          alt={`Vista aérea de ${cityName} — orla, cidade e rio Amazonas`}
          width={1366}
          height={768}
          className="absolute inset-0 z-0 w-full h-full object-cover object-[42%_62%] md:object-[center_55%]"
          loading="eager"
          fetchPriority="high"
          decoding="async"
        />
      )}

      {/* Degradê azul institucional LOCALIZADO: no celular, a base (textos)
          recebe o azul; no desktop, a faixa da esquerda (textos). O restante
          da paisagem permanece com as cores naturais da foto. */}
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 z-[1]',
          hasCover
            ? 'bg-gradient-to-t md:bg-gradient-to-r from-[#1754AE] from-20% via-[#1754AE]/80 via-50% to-transparent to-75% md:from-[#1754AE] md:via-[#1754AE]/85 md:via-40% md:to-65%'
            : 'bg-gradient-to-br from-[#1754AE] via-[#12428C] to-[#0D3067]',
        )}
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 py-12 sm:py-16 md:py-24">
        <div className="max-w-2xl space-y-4 text-white">
          {theme.regionLabel && (
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-1 rounded-full text-xs font-medium text-white/90">
              <span className="w-2 h-2 rounded-full bg-[#E63239] motion-safe:animate-pulse" />
              <span>{theme.regionLabel}</span>
            </div>
          )}

          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight drop-shadow-[0_2px_8px_rgba(13,48,103,0.55)]">
            Sua cidade,{' '}
            <span className="text-[#E63239] drop-shadow-[0_1px_4px_rgba(255,255,255,0.35)]">
              mais perto de você
            </span>
          </h1>

          {/* Nome da cidade: elegante e discreto */}
          <p className="flex items-center gap-2 text-sm sm:text-base text-white/90 font-medium">
            <svg
              className="w-4 h-4 flex-shrink-0 text-white/80"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>{cityName}</span>
          </p>

          <p className="text-sm sm:text-base text-white/80 leading-relaxed max-w-xl drop-shadow-[0_1px_4px_rgba(13,48,103,0.45)]">
            {message}
          </p>

          {/* Campo de busca integrado ao banner */}
          <div className="pt-2">
            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="relative flex items-center bg-white rounded-xl shadow-lg p-1.5 max-w-xl text-slate-800"
            >
              <label htmlFor="city-banner-search" className="sr-only">
                Buscar estabelecimentos em {cityName}
              </label>
              <svg
                className="w-5 h-5 text-slate-400 ml-2.5 flex-shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                id="city-banner-search"
                type="text"
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar estabelecimentos, bebidas, mercearias..."
                className="flex-1 border-none shadow-none focus-visible:ring-0 text-sm placeholder:text-slate-400 h-10 px-3 bg-transparent outline-none"
              />
              {searchValue && (
                <button
                  type="button"
                  onClick={onSearchClear}
                  className="text-xs text-slate-400 hover:text-slate-600 px-2 font-medium"
                >
                  Limpar
                </button>
              )}
              <button
                type="submit"
                className="bg-[#E63239] hover:bg-[#c9242a] text-white px-5 rounded-lg font-semibold text-xs h-10 shadow-sm flex-shrink-0"
              >
                Buscar
              </button>
            </form>
          </div>
        </div>
      </div>
    </section>
  )
}

export default CityBanner
