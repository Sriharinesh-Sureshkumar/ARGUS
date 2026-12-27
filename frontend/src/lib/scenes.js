const files = import.meta.glob('../assets/scenes/*.{png,webp,jpg,jpeg,avif}', {
  eager: true,
  query: '?url',
  import: 'default',
})

// Picture name -> address, such as { home: '/assets/home.jpg' }. The names are
// listed in the README in src/assets/scenes. The pictures are decoration.
export const SCENES = Object.fromEntries(
  Object.entries(files).map(([path, src]) => [path.match(/\/([^/]+)\.\w+$/)[1].toLowerCase(), src]),
)
