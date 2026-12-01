import { useEffect, useState } from 'react'
import { getCompositor } from '../engine/engine'
import { formatRemaining } from '../store/playback'

/** Thời gian còn lại của video / mục danh sách trên ô input; đỏ khi còn <= 10 giây và đang ở Program. */
export function RemainingTime({ id, isProgram, lifted = false }: { id: string; isProgram: boolean; lifted?: boolean }) {
  const [sec, setSec] = useState<number | null>(null)
  useEffect(() => {
    const read = (): void => {
      const r = (getCompositor()?.getSource(id) as { remainingSec?: number | null } | undefined)?.remainingSec ?? null
      setSec((prev) => (prev !== null && r !== null && Math.ceil(prev) === Math.ceil(r) ? prev : r))
    }
    read()
    const t = setInterval(read, 250)
    return () => clearInterval(t)
  }, [id])
  if (sec === null) return null
  const urgent = isProgram && sec <= 10
  return (
    <span
      className={`absolute ${lifted ? 'bottom-[15px]' : 'bottom-1'} left-12 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${urgent ? 'bg-program text-white' : 'bg-black/70'}`}
      title="Thời gian còn lại"
      aria-label={`Còn lại ${formatRemaining(sec)}`}
    >
      -{formatRemaining(sec)}
    </span>
  )
}
