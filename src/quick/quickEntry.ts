import '../styles/app.css'
import { initThemeToggles } from '../theme/themeToggle'
import { initCarousels } from './carousel'

// The Quick view page's only script: the content is prerendered HTML, so this just enhances the carousels and wires
// the dark-mode button.
initCarousels()
initThemeToggles()
