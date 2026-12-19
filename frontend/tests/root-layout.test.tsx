// React 19's Node server entry is required here; the browser entry needs MessageChannel in jsdom.
import { renderToStaticMarkup } from 'react-dom/server.node';
import RootLayout from '@/app/layout';

describe('RootLayout', () => {
  it('renders the html shell, skip link, and application providers around page content', () => {
    const markup = renderToStaticMarkup(<RootLayout>Page content</RootLayout>);

    expect(markup).toContain('lang="en"');
    expect(markup).toContain('Skip to content');
    expect(markup).toContain('Page content');
  });
});
