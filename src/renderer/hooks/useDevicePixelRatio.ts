// useDevicePixelRatio — screen pixels per CSS pixel, kept current.
//
// It is about 1 on a 1080p monitor at 100% scaling, 1.5 or 2 on a 4K one, and
// it also moves with the window zoom (Ctrl+= / Ctrl+−) and when the window is
// dragged to a monitor with different scaling. Nothing fires an event for it,
// so a `resolution` media query is armed at the current ratio and re-armed
// each time it stops matching (the same technique as Settings' Window zoom
// row). First used by the Graph map, to choose how strongly a Da'Maps painting
// is sharpened (damapsPictures.ts `darkSharpenFor`).

import { useEffect, useState } from 'react'

export function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1)
  useEffect(() => {
    let mq: MediaQueryList | null = null
    const onChange = () => { setDpr(window.devicePixelRatio || 1); arm() }
    const arm = () => {
      mq?.removeEventListener('change', onChange)
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      mq.addEventListener('change', onChange)
    }
    arm()
    return () => mq?.removeEventListener('change', onChange)
  }, [])
  return dpr
}
