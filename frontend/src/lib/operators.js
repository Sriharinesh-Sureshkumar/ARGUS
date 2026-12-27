const files = import.meta.glob('../assets/operators/*.{png,webp,jpg,jpeg,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
})

// Example player number -> { src, name }, read from the file names. See the
// README in src/assets/operators. The pictures are decoration.
export const OPERATORS = Object.fromEntries(
  Object.entries(files).flatMap(([path, src]) => {
    const match = path.match(/\/(\d+)-([^/]+)\.\w+$/)
    if (!match) return []
    const name = match[2].replace(/[-_]+/g, ' ')
    return [[Number(match[1]), { src, name: name.charAt(0).toUpperCase() + name.slice(1) }]]
  }),
)
