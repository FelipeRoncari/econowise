import { Cabecalho } from '@/componentes/base'
import { FiltroPeriodo } from '@/componentes/FiltroPeriodo'
import { t } from '@/lib/idioma'

export default function EmConstrucao({ titulo }: { titulo: string }) {
  return (
    <>
      <Cabecalho titulo={titulo} subtitulo={t('Página ainda não implementada no EconoWise.')}>
        <FiltroPeriodo />
      </Cabecalho>
      <div className="rounded-2xl border border-dashed border-[#cbd5e1] bg-white p-10 text-center text-[14px] text-[#64748b]">
        {t('Esta página entra numa próxima etapa da fase 5.')}
      </div>
    </>
  )
}
