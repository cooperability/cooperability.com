import fs from 'fs'
import path from 'path'
import { generateMetadata } from '../../app/stash/[slug]/page'
import { getAllStashData } from '../../lib/stash'

jest.mock('next-mdx-remote/rsc', () => ({ MDXRemote: () => null }))

/**
 * Route-level config that has no other surface to assert on. `revalidate`,
 * `themeColor` and the canonical host are all single lines that change how the
 * whole site is served, and nothing else in the suite would notice them moving.
 */

const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8')

describe('canonical host', () => {
  // The apex 308s to www at the Vercel domain layer, so www is what every
  // canonical link, share card and sitemap entry must claim. Four files name
  // the host independently; before this PR they disagreed, and nothing but
  // this test stops them drifting apart again.
  const FILES = [
    'src/app/layout.tsx',
    'src/app/page.tsx',
    'next-sitemap.config.js',
    'src/lib/llms.ts',
  ]

  it.each(FILES)('%s names the site host', (file) => {
    expect(read(file)).toMatch(/https:\/\/(www\.)?cooperability\.com/)
  })

  it('uses one origin across metadata, structured data and the sitemap', () => {
    const origins = new Set(
      FILES.flatMap((file) =>
        [...read(file).matchAll(/https:\/\/(?:www\.)?cooperability\.com/g)].map(
          (match) => match[0]
        )
      )
    )
    expect([...origins]).toEqual(['https://www.cooperability.com'])
  })
})

describe('canonical links', () => {
  // Read from disk so a new page fails here until it names its own canonical.
  // One set in the root layout would be inherited by every page that omits it.
  const STATIC_ROUTES = fs
    .readdirSync(path.join(process.cwd(), 'src/app'), { recursive: true })
    .map(String)
    .filter((file) => path.basename(file) === 'page.tsx' && !file.includes('['))
    .map((file) => {
      const dir = path.dirname(file).split(path.sep).join('/')
      return dir === '.' ? '/' : `/${dir}`
    })

  it('finds every static route', () => {
    expect(STATIC_ROUTES).toEqual(
      expect.arrayContaining(['/', '/demos', '/stash'])
    )
  })

  it.each(STATIC_ROUTES)('%s names itself as canonical', async (route) => {
    const page = await import(`../../app${route === '/' ? '' : route}/page`)
    expect(page.metadata.alternates?.canonical).toBe(route)
  })

  it.each(getAllStashData().map(({ id }) => id))(
    '/stash/%s names itself as canonical and has a description',
    async (slug) => {
      const metadata = await generateMetadata({
        params: Promise.resolve({ slug }),
      })
      expect(metadata.alternates?.canonical).toBe(`/stash/${slug}`)
      expect(metadata.description).toEqual(expect.stringMatching(/\S/))
    }
  )
})

describe('/demos', () => {
  it('declares no revalidate window', async () => {
    // The page fetches nothing. `export const revalidate = 86400` made it an
    // ISR route that re-rendered identical HTML once a day for no gain.
    const page = await import('../../app/demos/page')
    expect((page as Record<string, unknown>).revalidate).toBeUndefined()
  })
})

describe('root layout viewport', () => {
  it('gives the browser chrome a colour for each scheme', async () => {
    // A lone '#ffffff' painted the chrome white behind the dark theme.
    const { viewport } = await import('../../app/layout')
    expect(Array.isArray(viewport.themeColor)).toBe(true)

    const entries = viewport.themeColor as Array<{
      media: string
      color: string
    }>
    expect(entries.map((entry) => entry.media)).toEqual([
      '(prefers-color-scheme: light)',
      '(prefers-color-scheme: dark)',
    ])
    expect(new Set(entries.map((entry) => entry.color)).size).toBe(2)
  })
})
