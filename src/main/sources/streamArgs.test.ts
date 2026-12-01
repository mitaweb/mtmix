import { describe, expect, it } from 'vitest'
import { defaultStreamInput, type StreamInput } from '../../shared/remoteInputs'
import { buildStreamInputUrl, buildStreamDecodeArgs, detectProtocol, maskStreamText, maskStreamUrl, validateStreamInput } from './streamArgs'

const base = (p: Partial<StreamInput>): StreamInput => ({ ...defaultStreamInput('s1'), ...p })

describe('detectProtocol', () => {
  it('nhận biết giao thức từ URL', () => {
    expect(detectProtocol('rtmp://a/b/c')).toBe('rtmp')
    expect(detectProtocol('rtmps://a/b/c')).toBe('rtmp')
    expect(detectProtocol('srt://1.2.3.4:9000')).toBe('srt')
    expect(detectProtocol('rtsp://cam/stream1')).toBe('rtsp')
    expect(detectProtocol('https://x/live/index.m3u8?t=1')).toBe('hls')
    expect(detectProtocol('http://x/stream.ts')).toBe('http')
    expect(detectProtocol('udp://@:1234')).toBe('udp')
    expect(detectProtocol('file:///c:/a.mp4')).toBeNull()
    expect(detectProtocol('hello')).toBeNull()
  })
})

describe('buildStreamInputUrl', () => {
  it('RTMP listen dùng cổng/app/khoá', () => {
    const c = base({ protocol: 'rtmp', mode: 'listen', listenPort: 1936, listenApp: 'live', streamKey: 'abc' })
    expect(buildStreamInputUrl(c)).toBe('rtmp://0.0.0.0:1936/live/abc')
  })
  it('RTMP pull giữ nguyên URL', () => {
    expect(buildStreamInputUrl(base({ protocol: 'rtmp', mode: 'pull', url: 'rtmp://host/app/key' }))).toBe('rtmp://host/app/key')
  })
  it('SRT caller thêm mode, latency (micro giây) và passphrase đã mã hoá', () => {
    const u = buildStreamInputUrl(base({ protocol: 'srt', mode: 'pull', url: 'srt://127.0.0.1:9000', latencyMs: 200, passphrase: 'pa ss&word12' }))
    expect(u.startsWith('srt://127.0.0.1:9000?')).toBe(true)
    const q = new URLSearchParams(u.split('?')[1])
    expect(q.get('mode')).toBe('caller')
    expect(q.get('latency')).toBe('200000')
    expect(q.get('passphrase')).toBe('pa ss&word12')
    expect(u).toContain('pa%20ss%26word12')
  })
  it('SRT URL đã có query: ghi đè mode/latency người dùng nhập, giữ tham số khác (streamid)', () => {
    const u = buildStreamInputUrl(base({ protocol: 'srt', mode: 'pull', url: 'srt://h:1?streamid=cam1&mode=listener&latency=5', latencyMs: 80 }))
    const q = new URLSearchParams(u.split('?')[1])
    expect(q.get('streamid')).toBe('cam1')
    expect(q.get('mode')).toBe('caller')
    expect(q.get('latency')).toBe('80000')
  })
  it('SRT listen mở 0.0.0.0:cổng với mode=listener', () => {
    const u = buildStreamInputUrl(base({ protocol: 'srt', mode: 'listen', listenPort: 9100, latencyMs: 120 }))
    expect(u.startsWith('srt://0.0.0.0:9100?')).toBe(true)
    expect(new URLSearchParams(u.split('?')[1]).get('mode')).toBe('listener')
  })
  it('UDP thêm fifo_size + overrun_nonfatal', () => {
    const u = buildStreamInputUrl(base({ protocol: 'udp', mode: 'pull', url: 'udp://@:5000' }))
    expect(u).toBe('udp://@:5000?fifo_size=1000000&overrun_nonfatal=1')
  })
})

describe('buildStreamDecodeArgs', () => {
  const common = (a: string[]): void => {
    expect(a.slice(-1)).toEqual(['pipe:1'])
    expect(a).toContain('libx264')
    expect(a).toContain('zerolatency')
    expect(a[a.indexOf('-f', a.indexOf('-c:a')) + 1]).toBe('mp4')
    expect(a[a.indexOf('-movflags') + 1]).toBe('frag_keyframe+empty_moov+default_base_moof')
    expect(a[a.indexOf('-profile:v') + 1]).toBe('baseline')
    expect(a[a.indexOf('-g') + 1]).toBe('30')
    expect(a[a.indexOf('-vf') + 1]).toMatch(/min\(1920,iw\)/)
    expect(a[a.indexOf('-vf') + 1]).toMatch(/fps=30/)
    expect(a).toContain('-nostdin')
  }
  it('RTMP listen: -listen 1 đứng trước -i', () => {
    const a = buildStreamDecodeArgs(base({ protocol: 'rtmp', mode: 'listen' }))
    common(a)
    expect(a[a.indexOf('-listen') + 1]).toBe('1')
    expect(a.indexOf('-listen')).toBeLessThan(a.indexOf('-i'))
    expect(a[a.indexOf('-i') + 1]).toBe('rtmp://0.0.0.0:1935/live/mtmix')
  })
  it('RTMP pull: không có -listen, có -rtmp_live live', () => {
    const a = buildStreamDecodeArgs(base({ protocol: 'rtmp', mode: 'pull', url: 'rtmp://h/app/k' }))
    common(a)
    expect(a).not.toContain('-listen')
    expect(a[a.indexOf('-rtmp_live') + 1]).toBe('live')
  })
  it('SRT dùng URL có tham số, không dùng -listen', () => {
    const a = buildStreamDecodeArgs(base({ protocol: 'srt', mode: 'pull', url: 'srt://127.0.0.1:9000' }))
    common(a)
    expect(a).not.toContain('-listen')
    expect(a[a.indexOf('-i') + 1]).toContain('mode=caller')
  })
  it('RTSP chọn transport TCP/UDP', () => {
    expect(buildStreamDecodeArgs(base({ protocol: 'rtsp', mode: 'pull', url: 'rtsp://c/s', rtspTcp: true }))).toEqual(expect.arrayContaining(['-rtsp_transport', 'tcp']))
    expect(buildStreamDecodeArgs(base({ protocol: 'rtsp', mode: 'pull', url: 'rtsp://c/s', rtspTcp: false }))).toEqual(expect.arrayContaining(['-rtsp_transport', 'udp']))
  })
  it('HLS / HTTP bật reconnect của http', () => {
    for (const p of ['hls', 'http'] as const) {
      const a = buildStreamDecodeArgs(base({ protocol: p, mode: 'pull', url: 'http://x/a.m3u8' }))
      common(a)
      expect(a).toContain('-reconnect')
      expect(a.indexOf('-reconnect')).toBeLessThan(a.indexOf('-i'))
    }
  })
  it('input low-latency luôn có nobuffer và probe nhỏ', () => {
    const a = buildStreamDecodeArgs(base({ protocol: 'udp', mode: 'pull', url: 'udp://@:5000' }))
    expect(a[a.indexOf('-fflags') + 1]).toContain('nobuffer')
    expect(a).toContain('-probesize')
  })
})

describe('validateStreamInput', () => {
  it('chấp nhận cấu hình hợp lệ', () => {
    expect(validateStreamInput(base({ protocol: 'rtmp', mode: 'listen' }))).toEqual({ ok: true })
    expect(validateStreamInput(base({ protocol: 'srt', mode: 'pull', url: 'srt://127.0.0.1:9000' }))).toEqual({ ok: true })
  })
  it('từ chối URL rỗng, sai scheme, scheme nguy hiểm, ký tự điều khiển, bắt đầu bằng dấu -', () => {
    const bad = (p: Partial<StreamInput>): string => {
      const r = validateStreamInput(base({ mode: 'pull', ...p }))
      expect(r.ok).toBe(false)
      return r.ok ? '' : r.error
    }
    expect(bad({ protocol: 'rtmp', url: '' })).toMatch(/URL/)
    expect(bad({ protocol: 'rtmp', url: 'srt://h:1' })).toMatch(/rtmp/i)
    expect(bad({ protocol: 'http', url: 'file:///c:/secret' })).toMatch(/http/i)
    expect(bad({ protocol: 'http', url: '-i http://x' })).toBeTruthy()
    expect(bad({ protocol: 'http', url: 'http://x/\nfoo' })).toBeTruthy()
    expect(bad({ protocol: 'srt', url: 'srt://' })).toBeTruthy()
  })
  it('từ chối cổng sai, khoá rỗng/có "/" khi RTMP listen; mật khẩu SRT sai độ dài', () => {
    expect(validateStreamInput(base({ protocol: 'rtmp', mode: 'listen', listenPort: 70000 })).ok).toBe(false)
    expect(validateStreamInput(base({ protocol: 'rtmp', mode: 'listen', streamKey: '' })).ok).toBe(false)
    expect(validateStreamInput(base({ protocol: 'rtmp', mode: 'listen', streamKey: 'a/b' })).ok).toBe(false)
    expect(validateStreamInput(base({ protocol: 'srt', mode: 'listen', passphrase: 'short' })).ok).toBe(false)
    expect(validateStreamInput(base({ protocol: 'srt', mode: 'listen', passphrase: '1234567890' })).ok).toBe(true)
  })
  it('giao thức chỉ hỗ trợ pull không cho listen', () => {
    expect(validateStreamInput(base({ protocol: 'hls', mode: 'listen', url: 'http://x/a.m3u8' })).ok).toBe(false)
  })
})

describe('che bí mật', () => {
  it('maskStreamUrl che khoá RTMP, passphrase, userinfo, token', () => {
    expect(maskStreamUrl('rtmp://h/live/SECRETKEY')).toBe('rtmp://h/live/***')
    expect(maskStreamUrl('srt://h:9?mode=caller&passphrase=hunter2hunter2&latency=1')).toBe('srt://h:9?mode=caller&passphrase=***&latency=1')
    expect(maskStreamUrl('rtsp://admin:pw123@cam/s1')).toBe('rtsp://admin:***@cam/s1')
    expect(maskStreamUrl('https://x/a.m3u8?token=abc&x=1')).toBe('https://x/a.m3u8?token=***&x=1')
  })
  it('maskStreamText che mọi dạng của khoá/mật khẩu trong log', () => {
    const c = base({ protocol: 'rtmp', mode: 'listen', streamKey: 'topsecret', passphrase: 'pass phrase 12' })
    const t = maskStreamText('Opening rtmp://0.0.0.0:1935/live/topsecret and pass%20phrase%2012 plus pass phrase 12', c)
    expect(t).not.toMatch(/topsecret|pass phrase|pass%20phrase/)
    expect(t).toContain('***')
  })
  it('maskStreamText che userinfo trong URL pull', () => {
    const c = base({ protocol: 'rtsp', mode: 'pull', url: 'rtsp://admin:pw123@cam/s1' })
    expect(maskStreamText('Failed rtsp://admin:pw123@cam/s1', c)).not.toContain('pw123')
  })
})
