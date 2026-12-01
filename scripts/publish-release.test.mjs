import { describe, expect, it } from 'vitest'
import { contentTypeFor, latestYmlMatches, parseArgs, releaseFiles } from './publish-release.mjs'

describe('publish-release helpers', () => {
  it('lists the four assets electron-builder produces, latest.yml last', () => {
    expect(releaseFiles('1.2.3')).toEqual(['MTMix-1.2.3-win-x64.zip', 'MTMix-Setup-1.2.3.exe', 'MTMix-Setup-1.2.3.exe.blockmap', 'latest.yml'])
  })
  it('parses flags and reports unknown ones', () => {
    expect(parseArgs(['--notes', 'hi', '--dry-run'])).toMatchObject({ notes: 'hi', dryRun: true, errors: [] })
    expect(parseArgs(['--notes-file', 'a.md']).notesFile).toBe('a.md')
    expect(parseArgs(['--wat']).errors).toHaveLength(1)
    expect(parseArgs(['--notes']).errors).toHaveLength(1)
  })
  it('refuses a latest.yml from another version', () => {
    expect(latestYmlMatches("version: 0.2.0\nfiles:\n", '0.2.0')).toBe(true)
    expect(latestYmlMatches('version: 0.1.0\n', '0.2.0')).toBe(false)
    expect(latestYmlMatches('', '0.2.0')).toBe(false)
  })
  it('picks content types', () => {
    expect(contentTypeFor('a.zip')).toBe('application/zip')
    expect(contentTypeFor('a.exe.blockmap')).toBe('application/octet-stream')
  })
})
