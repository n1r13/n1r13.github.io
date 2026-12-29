import data from '../.generated/site.json';

// The sections that have projects in them, in the order the home page shows them.
export const sections = [...new Set(data.projects.map((p) => p.section))].map((name) => ({
  name,
  dark: data.projects.some((p) => p.section === name && p.dark), // only shown in dark mode
  id: `section-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
}));
