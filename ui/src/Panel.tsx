import { useId, useRef, type PointerEvent, type ReactNode } from 'react'

type Props = {
  open: boolean
  className: string
  title: string | null
  /** no handle and no pull-down: the panel stays up */
  fixed?: boolean
  onClose: () => void
  children: ReactNode
}

/** A floating panel that rises from the dock and closes when pulled down by its handle. */
export default function Panel({ open, className, title, fixed, onClose, children }: Props) {
  const id = useId()
  const swipe = useSwipeDown(onClose)
  return (
    <section
      className={`panel ${className} ${open ? 'open' : ''} ${fixed ? 'fixed' : ''}`}
      inert={!open}
      aria-labelledby={title ? id : undefined}
      ref={swipe.ref}
      {...swipe.handlers}
    >
      <div className="grab" {...(!fixed && swipe.grab)}>
        <span className="handle" />
        {title && <h2 id={id}>{title}</h2>}
      </div>
      {children}
    </section>
  )
}

/**
 * Pull a panel down to close it. The grab area (handle + title) starts the drag; the panel follows
 * the finger, and on release it closes if pulled past a quarter of its height or flicked down.
 */
function useSwipeDown(onClose: () => void) {
  const ref = useRef<HTMLElement>(null)
  const drag = useRef<{ id: number; y0: number; t0: number; dy: number } | null>(null)

  const end = (e: PointerEvent) => {
    const d = drag.current
    const el = ref.current
    if (!d || !el || d.id !== e.pointerId) return
    drag.current = null
    el.style.transition = ''
    el.style.transform = '' // the CSS transition then springs it back, or carries it away if closing
    const speed = d.dy / Math.max(1, e.timeStamp - d.t0) // px per ms
    if (d.dy > el.offsetHeight * 0.25 || (d.dy > 24 && speed > 0.5)) onClose()
  }

  return {
    ref,
    grab: {
      onPointerDown: (e: PointerEvent) => {
        drag.current = { id: e.pointerId, y0: e.clientY, t0: e.timeStamp, dy: 0 }
        ref.current?.setPointerCapture(e.pointerId)
        if (ref.current) ref.current.style.transition = 'none'
      },
    },
    handlers: {
      onPointerMove: (e: PointerEvent) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId || !ref.current) return
        d.dy = Math.max(0, e.clientY - d.y0)
        ref.current.style.transform = `translateY(${d.dy}px)`
      },
      onPointerUp: end,
      onPointerCancel: end,
    },
  }
}
