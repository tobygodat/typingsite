// The inline first paint needs these IDs without loading the rest of the app.
// Studio keeps the original 'dark' ID in stored profiles.
export const DARK_THEMES = ['dark', 'tide', 'ember', 'grove', 'iris', 'slate', 'terminal', 'midnight', 'nord'];
export const LIGHT_THEMES = ['light', 'porcelain', 'paper', 'shadcn', 'soft', 'swiss', 'e-ink'];

export const themeName = (id: string) => id === 'dark' ? 'Studio' : id.charAt(0).toUpperCase() + id.slice(1);
