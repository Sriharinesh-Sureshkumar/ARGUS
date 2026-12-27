export const REPO_URL = 'https://github.com/Sriharinesh-Sureshkumar/ARGUS'
export const ISSUES_URL = `${REPO_URL}/issues`

// Everything the search box can open besides uploads and players.
export const PAGES = [
  { title: 'Home', note: 'What ARGUS does', to: '/' },
  { title: 'Upload', note: 'Rank players from a CSV file', to: '/upload' },
  { title: 'History', note: 'Past uploads', to: '/history' },
  { title: 'Clusters', note: 'Play styles and the player map', to: '/clusters' },
  { title: 'Aim check', note: 'Look at fights in one CS2 match', to: '/aim-check' },
  { title: 'Settings', note: 'Dark or light theme, text size and more', to: '/settings' },
  { title: 'Help', note: 'Common questions', to: '/help' },
  { title: 'CSV format', note: 'The 12 columns a file needs', to: '/help#csv' },
  { title: 'What the score means', note: 'Help', to: '/help#score' },
  { title: 'The site is slow', note: 'Help', to: '/help#slow' },
  { title: 'About', note: 'How ARGUS works and its limits', to: '/about' },
  { title: 'Privacy', note: 'What is stored and who can see it', to: '/privacy' },
  { title: 'Terms of use', note: 'How to use the results fairly', to: '/terms' },
  { title: 'Sign in', note: 'Preview', to: '/sign-in' },
]
