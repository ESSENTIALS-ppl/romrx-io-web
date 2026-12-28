import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { A2HS_TIP_COPY, a2hsPlatform, isStandalone, shouldShowA2hsTip, bodyForPlatform } from './addToHomeScreen'

describe('P1-13 Add to Home Screen', () => {
  it('index.html links the manifest and iOS icon; manifest opens the Today card inside /app/', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('<link rel="manifest" href="/assets/pwa/base.webmanifest" />')
    expect(html).toContain('href="/apple-touch-icon.png"')
    const m = JSON.parse(readFileSync(join(process.cwd(), '..', 'assets', 'pwa', 'base.webmanifest'), 'utf8'))
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="ROMRx Base" />')
    expect(m.name).toBe('ROMRx Base')
    expect(m.short_name).toBe('ROMRx Base')
    expect(m.icons.map((i: { src: string }) => i.src)).toEqual(['/icon-192.png', '/icon-512.png'])
    expect(m.start_url).toBe('/app/dashboard/my-protocol')
    expect(m.scope).toBe('/app/')
    expect(m.display).toBe('standalone')
    expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512'])
  })
  it('Netlify serves the /app/ Home Screen icons as PNG before the SPA fallback', () => {
    const repo = join(process.cwd(), '..')
    const toml = readFileSync(join(repo, 'netlify.toml'), 'utf8')
    const fallback = toml.indexOf('from = "/app/*"')
    expect(fallback).toBeGreaterThan(0)
    for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]] as const) {
      const rule = '[[redirects]]\n  from = "/app/' + name + '"\n  to = "/app/dist/' + name + '"\n  status = 200\n  force = true'
      const at = toml.indexOf(rule)
      expect(at, name).toBeGreaterThanOrEqual(0)
      expect(at, name).toBeLessThan(fallback)
      const png = readFileSync(join(repo, 'app', 'public', name))
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(png.readUInt32BE(16)).toBe(size)
      expect(png.readUInt32BE(20)).toBe(size)
    }
  })

  it('platform and standalone detection', () => {
    expect(a2hsPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1')).toBe('ios')
    expect(a2hsPlatform('Mozilla/5.0 (iPhone) CriOS/120')).toBe('other')
    expect(a2hsPlatform('Mozilla/5.0 (Linux; Android 14) Chrome/120')).toBe('android')
    expect(a2hsPlatform('Mozilla/5.0 (Windows NT 10.0)')).toBe('other')
    expect(isStandalone({ matchMedia: () => ({ matches: true }) })).toBe(true)
    expect(isStandalone({ navigator: { standalone: true } })).toBe(true)
    expect(isStandalone({ matchMedia: () => ({ matches: false }) })).toBe(false)
  })
  it('Stacy words in place; tip shows only on phones, not standalone, not dismissed', () => {
    expect(A2HS_TIP_COPY && Object.keys(A2HS_TIP_COPY)).toEqual(['title', 'body', 'iosSteps', 'androidButton', 'dismiss'])
    expect(A2HS_TIP_COPY?.title).toBe('Put ROMRx on your home screen')
    expect(shouldShowA2hsTip(null, 'ios', false, false)).toBe(false)
    const c = { title: 't', body: 'b', iosSteps: 'i', androidButton: 'a', dismiss: 'd' }
    expect(shouldShowA2hsTip(c, 'ios', false, false)).toBe(true)
    expect(shouldShowA2hsTip(c, 'other', false, false)).toBe(false)
    expect(shouldShowA2hsTip(c, 'android', true, false)).toBe(false)
    expect(shouldShowA2hsTip(c, 'android', false, true)).toBe(false)
  })
  it("Stacy note 6: the 'On Android' sentence shows on Android only", () => {
    const body = A2HS_TIP_COPY!.body
    expect(bodyForPlatform(body, 'ios')).toBe("Tap the icon to open ROMRx right to today's session.")
    expect(bodyForPlatform(body, 'ios')).not.toContain('Android')
    expect(bodyForPlatform(body, 'android')).toBe(body)
    expect(bodyForPlatform(body, 'android')).toContain('On Android, you can also use the Chrome menu')
  })
})
