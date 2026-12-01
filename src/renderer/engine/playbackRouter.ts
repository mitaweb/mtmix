// Quan sát store: khi Program / transition / overlay đổi, tự phát / dừng video và danh sách phát
// (logic quyết định nằm ở store/playback.ts, ở đây chỉ nối vào store).

import { playbackCommands } from '../store/playback'
import { useStore } from '../store/useStore'

export function startPlaybackRouter(): () => void {
  return useStore.subscribe((s, prev) => {
    if (s.production === prev.production) return
    const cmds = playbackCommands(prev.production, s.production)
    if (cmds.length > 0) s.dispatch({ type: 'applyPlayback', commands: cmds })
  })
}
